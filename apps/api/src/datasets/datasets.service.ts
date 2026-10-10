import { createHash, randomUUID } from 'node:crypto';

import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Prisma } from '@hidata/database';

import { AuditService } from '../audit/audit.service';
import type { RequestMetadata } from '../auth/auth.types';
import { ApiHttpException } from '../common/api-http-exception';
import type { ApiEnvironment } from '../config/environment';
import { AnalyticsClientService } from '../infrastructure/analytics-client.service';
import { DatabaseService } from '../infrastructure/database.service';
import { OBJECT_STORAGE, type ObjectStoragePort } from '../infrastructure/object-storage.port';
import { RedisService } from '../infrastructure/redis.service';
import type { CleaningPlanDto, StatisticsDto, UploadDatasetDto } from './dataset.dto';
import { validateUpload } from './upload-validation';

type DatasetWithVersions = Prisma.DatasetGetPayload<{
  include: {
    versions: { include: { cleaningOperations: true } };
    profiles: { include: { columns: true } };
  };
}>;

@Injectable()
export class DatasetsService {
  public constructor(
    @Inject(DatabaseService) private readonly database: DatabaseService,
    @Inject(AuditService) private readonly audit: AuditService,
    @Inject(AnalyticsClientService) private readonly analytics: AnalyticsClientService,
    @Inject(OBJECT_STORAGE) private readonly storage: ObjectStoragePort,
    @Inject(ConfigService) private readonly config: ConfigService<ApiEnvironment, true>,
    @Inject(RedisService) private readonly redis: RedisService,
  ) {}

  public async list(workspaceId: string, projectId: string) {
    await this.requireProject(workspaceId, projectId);
    const datasets = await this.database.dataset.findMany({
      where: { workspaceId, projectId },
      include: {
        versions: {
          orderBy: { versionNumber: 'desc' },
          include: { cleaningOperations: { orderBy: { position: 'asc' } } },
        },
        profiles: {
          orderBy: { createdAt: 'desc' },
          include: { columns: { orderBy: { position: 'asc' } } },
        },
      },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: 50,
    });
    return datasets.map((dataset) => this.serialize(dataset));
  }

  public async get(workspaceId: string, projectId: string, datasetId: string) {
    await this.requireProject(workspaceId, projectId);
    const dataset = await this.database.dataset.findFirst({
      where: { id: datasetId, workspaceId, projectId },
      include: {
        versions: {
          orderBy: { versionNumber: 'desc' },
          include: { cleaningOperations: { orderBy: { position: 'asc' } } },
        },
        profiles: {
          orderBy: { createdAt: 'desc' },
          include: { columns: { orderBy: { position: 'asc' } } },
        },
      },
    });
    if (!dataset) {
      throw new ApiHttpException(HttpStatus.NOT_FOUND, 'DATASET_NOT_FOUND', 'Dataset not found.');
    }
    return this.serialize(dataset);
  }

  public async upload(
    workspaceId: string,
    projectId: string,
    userId: string,
    file: Express.Multer.File | undefined,
    input: UploadDatasetDto,
    request: RequestMetadata,
  ) {
    await this.requireProject(workspaceId, projectId);

    let upload: ReturnType<typeof validateUpload>;
    let inspection: Awaited<ReturnType<AnalyticsClientService['inspect']>>;
    try {
      upload = validateUpload(
        file,
        input.name,
        this.config.get('DATASET_MAX_FILE_BYTES', { infer: true }),
      );
      inspection = await this.analytics.inspect(file!.buffer, upload.originalFilename);
      const expectedType = upload.extension === '.csv' ? 'CSV' : 'XLSX';
      const localChecksum = createHash('sha256').update(file!.buffer).digest('hex');
      if (
        inspection.file_type !== expectedType ||
        inspection.size_bytes !== file!.buffer.byteLength ||
        inspection.sha256 !== localChecksum
      ) {
        throw new ApiHttpException(
          HttpStatus.UNPROCESSABLE_ENTITY,
          'FILE_CONTENT_MISMATCH',
          'The file content does not match its extension.',
        );
      }
    } catch (error) {
      await this.audit.record(
        {
          action: 'dataset.upload_rejected',
          actorId: userId,
          workspaceId,
          targetType: 'Project',
          targetId: projectId,
          metadata: { code: this.errorCode(error, 'UPLOAD_REJECTED') },
        },
        request,
      );
      throw error;
    }

    const datasetId = randomUUID();
    const versionId = randomUUID();
    const storageKey = [
      'workspaces',
      workspaceId,
      'projects',
      projectId,
      'datasets',
      datasetId,
      'versions',
      versionId,
      `original${upload.extension}`,
    ].join('/');
    const dataset = await this.database.dataset.create({
      data: {
        id: datasetId,
        workspaceId,
        projectId,
        createdById: userId,
        name: upload.datasetName,
        status: 'UPLOADING',
      },
    });
    await this.audit.record(
      {
        action: 'dataset.upload_started',
        actorId: userId,
        workspaceId,
        targetType: 'Dataset',
        targetId: dataset.id,
      },
      request,
    );

    let objectStored = false;
    let versionPersisted = false;
    try {
      await this.storage.putImmutable({
        key: storageKey,
        body: file!.buffer,
        contentType: inspection.mime_type,
        checksumSha256: inspection.sha256,
      });
      objectStored = true;

      const metadata: Prisma.InputJsonValue = {
        fileType: inspection.file_type,
        columns: inspection.columns,
        sheetNames: inspection.sheet_names,
        sheets: inspection.sheets.map((sheet) => ({
          name: sheet.name,
          rowCount: sheet.row_count,
          columnCount: sheet.column_count,
          columns: sheet.columns,
        })),
      };
      const profileId = randomUUID();
      await this.database.$transaction([
        this.database.datasetVersion.create({
          data: {
            id: versionId,
            datasetId,
            createdById: userId,
            kind: 'ORIGINAL',
            versionNumber: 1,
            originalFilename: upload.originalFilename,
            storageBucket: this.storage.bucket,
            storageKey,
            mimeType: inspection.mime_type,
            fileExtension: upload.extension,
            sizeBytes: BigInt(inspection.size_bytes),
            checksumSha256: inspection.sha256,
            rowCount: inspection.row_count,
            columnCount: inspection.column_count,
            metadata,
            metadataExtractedAt: new Date(),
          },
        }),
        this.database.dataset.update({
          where: { id: datasetId },
          data: { status: 'QUEUED' },
        }),
        this.database.datasetProfile.create({
          data: {
            id: profileId,
            workspaceId,
            projectId,
            datasetId,
            datasetVersionId: versionId,
            status: 'QUEUED',
          },
        }),
      ]);
      versionPersisted = true;
      const startedAt = new Date();
      await this.database.$transaction([
        this.database.dataset.update({ where: { id: datasetId }, data: { status: 'PROCESSING' } }),
        this.database.datasetProfile.update({
          where: { id: profileId },
          data: { status: 'PROCESSING', startedAt },
        }),
      ]);

      let profile: Awaited<ReturnType<AnalyticsClientService['profile']>>;
      try {
        profile = await this.analytics.profile(file!.buffer, upload.originalFilename);
      } catch (error) {
        const code = this.errorCode(error, 'DATASET_PROFILING_FAILED');
        await this.database.$transaction([
          this.database.datasetProfile.update({
            where: { id: profileId },
            data: {
              status: 'FAILED',
              errorCode: code,
              errorMessage: 'The dataset could not be profiled.',
              completedAt: new Date(),
            },
          }),
          this.database.dataset.update({
            where: { id: datasetId },
            data: {
              status: 'FAILED',
              errorCode: code,
              errorMessage: 'The dataset was stored safely but could not be profiled.',
            },
          }),
        ]);
        await this.audit.record(
          {
            action: 'dataset.profile_failed',
            actorId: userId,
            workspaceId,
            targetType: 'Dataset',
            targetId: datasetId,
            metadata: { code, versionId, profileId },
          },
          request,
        );
        throw error;
      }

      const toJson = (value: unknown): Prisma.InputJsonValue => value as Prisma.InputJsonValue;
      await this.database.$transaction([
        this.database.datasetProfile.update({
          where: { id: profileId },
          data: {
            status: 'READY',
            profiledSheet: profile.profiled_sheet,
            availableSheets: toJson(profile.available_sheets),
            rowCount: profile.row_count,
            columnCount: profile.column_count,
            duplicateRowCount: profile.duplicate_row_count,
            duplicateRowPercentage: profile.duplicate_row_percentage,
            qualityScore: profile.quality.score,
            completenessScore: profile.quality.dimensions.completeness.score,
            validityScore: profile.quality.dimensions.validity.score,
            uniquenessScore: profile.quality.dimensions.uniqueness.score,
            consistencyScore: profile.quality.dimensions.consistency.score,
            qualityFormula: profile.quality.formula,
            qualityWeights: toJson(profile.quality.weights),
            qualityDimensions: toJson(profile.quality.dimensions),
            issues: toJson(profile.issues),
            errorCode: null,
            errorMessage: null,
            completedAt: new Date(),
            columns: {
              create: profile.columns.map((column) => ({
                name: column.name,
                position: column.position,
                inferredType: column.inferred_type,
                nullCount: column.null_count,
                nullPercentage: column.null_percentage,
                uniqueCount: column.unique_count,
                cardinality: column.cardinality,
                minValue: toJson(column.min_value),
                maxValue: toJson(column.max_value),
                mean: column.mean,
                median: column.median,
                standardDeviation: column.standard_deviation,
                sampleValues: toJson(column.sample_values),
                typeInconsistencyCount: column.type_inconsistency_count,
                typeInconsistencyPercentage: column.type_inconsistency_percentage,
                typeDistribution: toJson(column.type_distribution),
                distribution:
                  column.distribution === null ? Prisma.JsonNull : toJson(column.distribution),
              })),
            },
          },
        }),
        this.database.dataset.update({
          where: { id: datasetId },
          data: { status: 'READY', errorCode: null, errorMessage: null },
        }),
      ]);
      await this.audit.record(
        {
          action: 'dataset.upload_completed',
          actorId: userId,
          workspaceId,
          targetType: 'Dataset',
          targetId: datasetId,
          metadata: { versionId, profileId, checksumSha256: inspection.sha256 },
        },
        request,
      );
      return this.get(workspaceId, projectId, datasetId);
    } catch (error) {
      if (objectStored && !versionPersisted) {
        await this.storage.deleteUncommitted(storageKey).catch(() => undefined);
      }
      const code = this.errorCode(error, 'DATASET_INGESTION_FAILED');
      await this.database.dataset
        .update({
          where: { id: datasetId },
          data: {
            status: 'FAILED',
            errorCode: code,
            errorMessage: 'The dataset could not be ingested.',
          },
        })
        .catch(() => undefined);
      await this.audit.record(
        {
          action: 'dataset.upload_failed',
          actorId: userId,
          workspaceId,
          targetType: 'Dataset',
          targetId: datasetId,
          metadata: { code },
        },
        request,
      );
      if (error instanceof ApiHttpException) throw error;
      throw new ApiHttpException(
        HttpStatus.SERVICE_UNAVAILABLE,
        'DATASET_INGESTION_FAILED',
        'The dataset could not be ingested.',
      );
    }
  }

  public async previewCleaning(
    workspaceId: string,
    projectId: string,
    datasetId: string,
    input: CleaningPlanDto,
  ) {
    const source = await this.requireVersion(
      workspaceId,
      projectId,
      datasetId,
      input.sourceVersionId,
    );
    const body = await this.storage.get(source.storageKey);
    return this.analytics.clean(body, source.originalFilename, input.operations, false);
  }

  public async applyCleaning(
    workspaceId: string,
    projectId: string,
    datasetId: string,
    userId: string,
    input: CleaningPlanDto,
    request: RequestMetadata,
  ) {
    const source = await this.requireVersion(
      workspaceId,
      projectId,
      datasetId,
      input.sourceVersionId,
    );
    const sourceBody = await this.storage.get(source.storageKey);
    const cleaned = await this.analytics.clean(
      sourceBody,
      source.originalFilename,
      input.operations,
      true,
    );
    if (!cleaned.output_csv) {
      throw new ApiHttpException(
        HttpStatus.BAD_GATEWAY,
        'INVALID_CLEANING_RESPONSE',
        'Cleaning did not return a derived artifact.',
      );
    }
    const body = Buffer.from(cleaned.output_csv, 'utf8');
    const inspection = await this.analytics.inspect(body, 'cleaned.csv');
    const profile = await this.analytics.profile(body, 'cleaned.csv');
    const versionId = randomUUID();
    const profileId = randomUUID();
    const latest = await this.database.datasetVersion.aggregate({
      where: { datasetId },
      _max: { versionNumber: true },
    });
    const versionNumber = (latest._max.versionNumber ?? 0) + 1;
    const storageKey = [
      'workspaces',
      workspaceId,
      'projects',
      projectId,
      'datasets',
      datasetId,
      'versions',
      versionId,
      'cleaned.csv',
    ].join('/');
    await this.storage.putImmutable({
      key: storageKey,
      body,
      contentType: 'text/csv',
      checksumSha256: inspection.sha256,
    });
    const toJson = (value: unknown): Prisma.InputJsonValue => value as Prisma.InputJsonValue;
    try {
      await this.database.$transaction([
        this.database.datasetVersion.create({
          data: {
            id: versionId,
            datasetId,
            parentVersionId: source.id,
            createdById: userId,
            kind: 'CLEANED',
            versionNumber,
            originalFilename: `cleaned-v${versionNumber}.csv`,
            storageBucket: this.storage.bucket,
            storageKey,
            mimeType: 'text/csv',
            fileExtension: '.csv',
            sizeBytes: BigInt(body.byteLength),
            checksumSha256: inspection.sha256,
            rowCount: inspection.row_count,
            columnCount: inspection.column_count,
            metadata: toJson({ sourceVersionId: source.id, engine: 'hidata-cleaning-v1' }),
            metadataExtractedAt: new Date(),
            cleaningOperations: {
              create: cleaned.operations.map((item, position) => ({
                position,
                operation: String(item.operation.type),
                columnName: item.affected_column,
                parameters: toJson(item.operation),
                estimatedRows: item.estimated_affected_rows,
                affectedRows: item.affected_rows,
              })),
            },
          },
        }),
        this.database.datasetProfile.create({
          data: {
            id: profileId,
            workspaceId,
            projectId,
            datasetId,
            datasetVersionId: versionId,
            status: 'READY',
            profiledSheet: profile.profiled_sheet,
            availableSheets: toJson(profile.available_sheets),
            rowCount: profile.row_count,
            columnCount: profile.column_count,
            duplicateRowCount: profile.duplicate_row_count,
            duplicateRowPercentage: profile.duplicate_row_percentage,
            qualityScore: profile.quality.score,
            completenessScore: profile.quality.dimensions.completeness.score,
            validityScore: profile.quality.dimensions.validity.score,
            uniquenessScore: profile.quality.dimensions.uniqueness.score,
            consistencyScore: profile.quality.dimensions.consistency.score,
            qualityFormula: profile.quality.formula,
            qualityWeights: toJson(profile.quality.weights),
            qualityDimensions: toJson(profile.quality.dimensions),
            issues: toJson(profile.issues),
            startedAt: new Date(),
            completedAt: new Date(),
            columns: {
              create: profile.columns.map((column) => ({
                name: column.name,
                position: column.position,
                inferredType: column.inferred_type,
                nullCount: column.null_count,
                nullPercentage: column.null_percentage,
                uniqueCount: column.unique_count,
                cardinality: column.cardinality,
                minValue: toJson(column.min_value),
                maxValue: toJson(column.max_value),
                mean: column.mean,
                median: column.median,
                standardDeviation: column.standard_deviation,
                sampleValues: toJson(column.sample_values),
                typeInconsistencyCount: column.type_inconsistency_count,
                typeInconsistencyPercentage: column.type_inconsistency_percentage,
                typeDistribution: toJson(column.type_distribution),
                distribution:
                  column.distribution === null ? Prisma.JsonNull : toJson(column.distribution),
              })),
            },
          },
        }),
      ]);
    } catch (error) {
      await this.storage.deleteUncommitted(storageKey).catch(() => undefined);
      throw error;
    }
    await this.audit.record(
      {
        action: 'dataset.version_created',
        actorId: userId,
        workspaceId,
        targetType: 'DatasetVersion',
        targetId: versionId,
        metadata: { datasetId, sourceVersionId: source.id, versionNumber },
      },
      request,
    );
    return this.get(workspaceId, projectId, datasetId);
  }

  public async executeQuery(
    workspaceId: string,
    projectId: string,
    datasetId: string,
    userId: string,
    mode: 'VISUAL' | 'SQL',
    versionId: string,
    specification: Record<string, unknown>,
  ) {
    const version = await this.requireVersion(workspaceId, projectId, datasetId, versionId);
    const cacheKey = `query:${workspaceId}:${versionId}:${createHash('sha256').update(JSON.stringify(specification)).digest('hex')}`;
    type QueryResult = Awaited<ReturnType<AnalyticsClientService['query']>>;
    let result = await this.redis.getJson<QueryResult>(cacheKey).catch(() => null);
    const cached = result !== null;
    if (!result) {
      const body = await this.storage.get(version.storageKey);
      result = await this.analytics.query(body, version.originalFilename, specification);
      await this.redis.setJson(cacheKey, result, 60).catch(() => undefined);
    }
    const history = await this.database.queryHistory.create({
      data: {
        workspaceId,
        projectId,
        datasetId,
        datasetVersionId: versionId,
        userId,
        mode,
        query: specification as Prisma.InputJsonValue,
        rowCount: result.row_count,
        durationMs: result.duration_ms,
        truncated: result.truncated,
      },
    });
    return { ...result, historyId: history.id, datasetVersionId: versionId, cached };
  }

  public async queryHistory(workspaceId: string, projectId: string, datasetId: string) {
    await this.requireProject(workspaceId, projectId);
    const dataset = await this.database.dataset.findFirst({
      where: { id: datasetId, workspaceId, projectId },
      select: { id: true },
    });
    if (!dataset) {
      throw new ApiHttpException(HttpStatus.NOT_FOUND, 'DATASET_NOT_FOUND', 'Dataset not found.');
    }
    const history = await this.database.queryHistory.findMany({
      where: { workspaceId, projectId, datasetId },
      orderBy: { createdAt: 'desc' },
      take: 50,
    });
    return history.map((item) => ({
      id: item.id,
      datasetVersionId: item.datasetVersionId,
      mode: item.mode,
      query: item.query,
      rowCount: item.rowCount,
      durationMs: item.durationMs,
      truncated: item.truncated,
      createdAt: item.createdAt.toISOString(),
    }));
  }

  public async statistics(
    workspaceId: string,
    projectId: string,
    datasetId: string,
    input: StatisticsDto,
  ) {
    const version = await this.requireVersion(
      workspaceId,
      projectId,
      datasetId,
      input.datasetVersionId,
    );
    const body = await this.storage.get(version.storageKey);
    const result = await this.analytics.statistics(body, version.originalFilename, {
      columns: input.columns,
      percentiles: input.percentiles ?? [5, 25, 50, 75, 95],
      histogram_bins: input.histogramBins ?? 10,
    });
    return {
      ...result,
      datasetId,
      datasetVersionId: version.id,
      datasetVersionChecksum: version.checksumSha256,
      engineVersion: 'hidata-statistics-v1',
    };
  }

  public async generateInsights(
    workspaceId: string,
    projectId: string,
    datasetId: string,
    userId: string,
    versionId: string,
  ) {
    const version = await this.database.datasetVersion.findFirst({
      where: { id: versionId, dataset: { id: datasetId, workspaceId, projectId } },
      include: { profile: { include: { columns: { orderBy: { position: 'asc' } } } } },
    });
    if (!version)
      throw new ApiHttpException(
        HttpStatus.NOT_FOUND,
        'DATASET_VERSION_NOT_FOUND',
        'Dataset version not found.',
      );
    if (!version.profile || version.profile.status !== 'READY')
      throw new ApiHttpException(
        HttpStatus.CONFLICT,
        'DATASET_PROFILE_NOT_READY',
        'The dataset profile is not ready.',
      );
    const date = version.profile.columns.find((column) =>
      ['DATE', 'DATETIME'].includes(column.inferredType),
    );
    const metrics = version.profile.columns
      .filter((column) => ['INTEGER', 'NUMBER'].includes(column.inferredType))
      .slice(0, 10);
    const category = version.profile.columns.find(
      (column) => column.inferredType === 'STRING' && column.cardinality.toNumber() <= 0.5,
    );
    if (!metrics.length)
      throw new ApiHttpException(
        HttpStatus.UNPROCESSABLE_ENTITY,
        'INSIGHTS_UNSUPPORTED_DATASET',
        'At least one numerical column is required for automated insights.',
      );
    const specification = {
      date_column: date?.name ?? null,
      metric_columns: metrics.map((column) => column.name),
      category_column: category?.name ?? null,
      moving_average_window: 3,
      forecast_periods: 3,
    };
    const body = await this.storage.get(version.storageKey);
    const result = await this.analytics.insights(body, version.originalFilename, specification);
    return this.database.$transaction(async (transaction) => {
      const analysis = await transaction.analysis.create({
        data: {
          workspaceId,
          projectId,
          datasetId,
          datasetVersionId: versionId,
          createdById: userId,
          status: 'COMPLETED',
          specification,
          methodology: result.methodology,
          rowCount: result.row_count,
          completedAt: new Date(),
        },
      });
      if (result.insights.length)
        await transaction.insight.createMany({
          data: result.insights.map((item) => ({
            analysisId: analysis.id,
            kind: item.kind,
            title: item.title,
            summary: item.summary,
            rankScore: item.rank_score,
            magnitude: item.magnitude,
            confidence: item.confidence,
            relevance: item.business_relevance,
            evidence: item.evidence as Prisma.InputJsonValue,
            method: item.method,
          })),
        });
      if (result.forecasts.length)
        await transaction.insight.createMany({
          data: result.forecasts.map((item) => ({
            analysisId: analysis.id,
            kind: 'FORECAST',
            title: `${item.column} forecast`,
            summary: item.disclaimer,
            rankScore: 50 * item.confidence,
            magnitude: 0,
            confidence: item.confidence,
            relevance: 0.5,
            evidence: item.historical_context as Prisma.InputJsonValue,
            method: item.method,
            forecast: {
              points: item.forecast,
              uncertainty: item.uncertainty,
              disclaimer: item.disclaimer,
            } as Prisma.InputJsonValue,
          })),
        });
      if (result.anomalies.length)
        await transaction.anomaly.createMany({
          data: result.anomalies.map((item) => ({
            analysisId: analysis.id,
            kind: item.kind,
            columnName: item.column,
            period: item.period ?? null,
            value: item.value,
            expected: item.expected ?? null,
            score: item.z_score ?? null,
            method: item.method,
            evidence: item.evidence as Prisma.InputJsonValue,
          })),
        });
      return transaction.analysis.findUniqueOrThrow({
        where: { id: analysis.id },
        include: {
          insights: { orderBy: { rankScore: 'desc' } },
          anomalies: { orderBy: { createdAt: 'asc' } },
          datasetVersion: { select: { checksumSha256: true, versionNumber: true } },
        },
      });
    });
  }

  public async insights(workspaceId: string, projectId: string, datasetId: string) {
    await this.requireProject(workspaceId, projectId);
    const dataset = await this.database.dataset.findFirst({
      where: { id: datasetId, workspaceId, projectId },
      select: { id: true },
    });
    if (!dataset)
      throw new ApiHttpException(HttpStatus.NOT_FOUND, 'DATASET_NOT_FOUND', 'Dataset not found.');
    return this.database.analysis.findMany({
      where: { workspaceId, projectId, datasetId },
      orderBy: { createdAt: 'desc' },
      take: 20,
      include: {
        insights: { orderBy: { rankScore: 'desc' } },
        anomalies: { orderBy: { createdAt: 'asc' } },
        datasetVersion: { select: { checksumSha256: true, versionNumber: true } },
      },
    });
  }

  private async requireVersion(
    workspaceId: string,
    projectId: string,
    datasetId: string,
    versionId: string,
  ) {
    const version = await this.database.datasetVersion.findFirst({
      where: { id: versionId, dataset: { id: datasetId, workspaceId, projectId } },
    });
    if (!version)
      throw new ApiHttpException(
        HttpStatus.NOT_FOUND,
        'DATASET_VERSION_NOT_FOUND',
        'Dataset version not found.',
      );
    return version;
  }

  private async requireProject(workspaceId: string, projectId: string): Promise<void> {
    const project = await this.database.project.findFirst({
      where: { id: projectId, workspaceId },
      select: { id: true },
    });
    if (!project) {
      throw new ApiHttpException(HttpStatus.NOT_FOUND, 'PROJECT_NOT_FOUND', 'Project not found.');
    }
  }

  private errorCode(error: unknown, fallback: string): string {
    if (!(error instanceof ApiHttpException)) return fallback;
    const response = error.getResponse();
    if (typeof response !== 'object' || response === null || !('code' in response)) return fallback;
    return typeof response.code === 'string' ? response.code : fallback;
  }

  private serialize(dataset: DatasetWithVersions) {
    const profile = dataset.profiles[0];
    const number = (value: { toNumber(): number } | null): number | null =>
      value === null ? null : value.toNumber();
    const quality =
      profile?.qualityScore === null || !profile
        ? null
        : {
            score: profile.qualityScore.toNumber(),
            formula: profile.qualityFormula!,
            weights: profile.qualityWeights,
            dimensions: profile.qualityDimensions,
          };
    return {
      id: dataset.id,
      workspaceId: dataset.workspaceId,
      projectId: dataset.projectId,
      createdById: dataset.createdById,
      name: dataset.name,
      status: dataset.status,
      errorCode: dataset.errorCode,
      errorMessage: dataset.errorMessage,
      createdAt: dataset.createdAt.toISOString(),
      updatedAt: dataset.updatedAt.toISOString(),
      versions: dataset.versions.map((version) => ({
        id: version.id,
        parentVersionId: version.parentVersionId,
        kind: version.kind,
        versionNumber: version.versionNumber,
        originalFilename: version.originalFilename,
        mimeType: version.mimeType,
        fileExtension: version.fileExtension,
        sizeBytes: version.sizeBytes.toString(),
        checksumSha256: version.checksumSha256,
        rowCount: version.rowCount,
        columnCount: version.columnCount,
        metadata: version.metadata,
        metadataExtractedAt: version.metadataExtractedAt?.toISOString() ?? null,
        createdAt: version.createdAt.toISOString(),
        cleaningOperations: version.cleaningOperations.map((operation) => ({
          id: operation.id,
          position: operation.position,
          operation: operation.operation,
          columnName: operation.columnName,
          parameters: operation.parameters,
          estimatedRows: operation.estimatedRows,
          affectedRows: operation.affectedRows,
        })),
      })),
      profile: profile
        ? {
            id: profile.id,
            datasetVersionId: profile.datasetVersionId,
            status: profile.status,
            profiledSheet: profile.profiledSheet,
            availableSheets: profile.availableSheets ?? [],
            rowCount: profile.rowCount,
            columnCount: profile.columnCount,
            duplicateRowCount: profile.duplicateRowCount,
            duplicateRowPercentage: number(profile.duplicateRowPercentage),
            quality,
            issues: profile.issues ?? [],
            errorCode: profile.errorCode,
            errorMessage: profile.errorMessage,
            startedAt: profile.startedAt?.toISOString() ?? null,
            completedAt: profile.completedAt?.toISOString() ?? null,
            createdAt: profile.createdAt.toISOString(),
            updatedAt: profile.updatedAt.toISOString(),
            columns: profile.columns.map((column) => ({
              id: column.id,
              name: column.name,
              position: column.position,
              inferredType: column.inferredType,
              nullCount: column.nullCount,
              nullPercentage: column.nullPercentage.toNumber(),
              uniqueCount: column.uniqueCount,
              cardinality: column.cardinality.toNumber(),
              minValue: column.minValue ?? null,
              maxValue: column.maxValue ?? null,
              mean: column.mean,
              median: column.median,
              standardDeviation: column.standardDeviation,
              sampleValues: column.sampleValues,
              typeInconsistencyCount: column.typeInconsistencyCount,
              typeInconsistencyPercentage: column.typeInconsistencyPercentage.toNumber(),
              typeDistribution: column.typeDistribution,
              distribution: column.distribution ?? null,
            })),
          }
        : null,
    };
  }
}
