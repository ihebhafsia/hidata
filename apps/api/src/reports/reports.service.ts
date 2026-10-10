import { createHash, randomUUID } from 'node:crypto';

import { HttpStatus, Inject, Injectable, type OnModuleInit } from '@nestjs/common';
import { Prisma } from '@hidata/database';
import { strToU8, zipSync } from 'fflate';
import PDFDocument from 'pdfkit';

import { ApiHttpException } from '../common/api-http-exception';
import { DatabaseService } from '../infrastructure/database.service';
import { OBJECT_STORAGE, type ObjectStoragePort } from '../infrastructure/object-storage.port';
import { JobQueueService, type ReportJobPayload } from '../jobs/job-queue.service';
import type { CreateReportDto } from './report.dto';

@Injectable()
export class ReportsService implements OnModuleInit {
  public constructor(
    @Inject(DatabaseService) private readonly database: DatabaseService,
    @Inject(OBJECT_STORAGE) private readonly storage: ObjectStoragePort,
    @Inject(JobQueueService) private readonly queue: JobQueueService,
  ) {}

  public onModuleInit(): void {
    this.queue.register((payload, progress) => this.process(payload, progress));
  }

  public async create(
    workspaceId: string,
    projectId: string,
    userId: string,
    input: CreateReportDto,
  ) {
    const version = await this.database.datasetVersion.findFirst({
      where: {
        id: input.datasetVersionId,
        dataset: { id: input.datasetId, workspaceId, projectId },
      },
      select: { id: true },
    });
    if (!version)
      throw new ApiHttpException(
        HttpStatus.NOT_FOUND,
        'DATASET_VERSION_NOT_FOUND',
        'Dataset version not found.',
      );
    const formats = [...new Set(input.formats)];
    const created = await this.database.$transaction(async (transaction) => {
      const job = await transaction.job.create({
        data: {
          workspaceId,
          projectId,
          createdById: userId,
          type: 'EXECUTIVE_REPORT',
          status: 'QUEUED',
          payload: {
            datasetId: input.datasetId,
            datasetVersionId: input.datasetVersionId,
            formats,
          },
        },
      });
      const report = await transaction.report.create({
        data: {
          workspaceId,
          projectId,
          datasetId: input.datasetId,
          datasetVersionId: input.datasetVersionId,
          createdById: userId,
          jobId: job.id,
          title: input.title,
          context: input.context ?? null,
          status: 'QUEUED',
          configuration: { formats, includeAiExplanations: input.includeAiExplanations ?? false },
        },
      });
      return { job, report };
    });
    try {
      await this.queue.enqueue(created.job.id, { reportId: created.report.id });
    } catch {
      await this.database.$transaction([
        this.database.job.update({
          where: { id: created.job.id },
          data: {
            status: 'FAILED',
            errorCode: 'QUEUE_UNAVAILABLE',
            errorMessage: 'The job queue is unavailable.',
            completedAt: new Date(),
          },
        }),
        this.database.report.update({
          where: { id: created.report.id },
          data: { status: 'FAILED' },
        }),
      ]);
    }
    return this.get(workspaceId, projectId, created.report.id);
  }

  public async list(workspaceId: string, projectId: string) {
    const reports = await this.database.report.findMany({
      where: { workspaceId, projectId },
      orderBy: { createdAt: 'desc' },
      take: 50,
      include: {
        job: true,
        artifacts: true,
        datasetVersion: { select: { versionNumber: true, checksumSha256: true } },
      },
    });
    return reports.map((report) => this.serialize(report));
  }

  public async get(workspaceId: string, projectId: string, reportId: string) {
    const report = await this.database.report.findFirst({
      where: { id: reportId, workspaceId, projectId },
      include: {
        job: true,
        artifacts: true,
        datasetVersion: { select: { versionNumber: true, checksumSha256: true } },
      },
    });
    if (!report)
      throw new ApiHttpException(HttpStatus.NOT_FOUND, 'REPORT_NOT_FOUND', 'Report not found.');
    return this.serialize(report);
  }

  public async retry(workspaceId: string, projectId: string, reportId: string) {
    const report = await this.get(workspaceId, projectId, reportId);
    if (!['FAILED', 'CANCELLED'].includes(report.job.status))
      throw new ApiHttpException(
        HttpStatus.CONFLICT,
        'JOB_NOT_RETRYABLE',
        'Only failed or cancelled jobs can be retried.',
      );
    await this.database.$transaction([
      this.database.job.update({
        where: { id: report.jobId },
        data: {
          status: 'QUEUED',
          progress: 0,
          errorCode: null,
          errorMessage: null,
          startedAt: null,
          completedAt: null,
          cancelledAt: null,
        },
      }),
      this.database.report.update({ where: { id: reportId }, data: { status: 'QUEUED' } }),
    ]);
    await this.queue.enqueue(report.jobId, { reportId });
    return this.get(workspaceId, projectId, reportId);
  }

  public async cancel(workspaceId: string, projectId: string, reportId: string) {
    const report = await this.get(workspaceId, projectId, reportId);
    if (report.job.status !== 'QUEUED')
      throw new ApiHttpException(
        HttpStatus.CONFLICT,
        'JOB_NOT_CANCELLABLE',
        'Only queued jobs can be cancelled.',
      );
    await this.queue.cancel(report.jobId);
    await this.database.$transaction([
      this.database.job.update({
        where: { id: report.jobId },
        data: { status: 'CANCELLED', cancelledAt: new Date() },
      }),
      this.database.report.update({ where: { id: reportId }, data: { status: 'CANCELLED' } }),
    ]);
    return this.get(workspaceId, projectId, reportId);
  }

  public async download(
    workspaceId: string,
    projectId: string,
    reportId: string,
    artifactId: string,
  ) {
    const artifact = await this.database.reportArtifact.findFirst({
      where: { id: artifactId, report: { id: reportId, workspaceId, projectId } },
    });
    if (!artifact)
      throw new ApiHttpException(
        HttpStatus.NOT_FOUND,
        'REPORT_ARTIFACT_NOT_FOUND',
        'Report artifact not found.',
      );
    return { artifact, body: await this.storage.get(artifact.storageKey) };
  }

  private async process(
    payload: ReportJobPayload,
    progress: (value: number) => Promise<void>,
  ): Promise<void> {
    const report = await this.database.report.findUnique({
      where: { id: payload.reportId },
      include: {
        job: true,
        dataset: true,
        datasetVersion: {
          include: { profile: { include: { columns: { orderBy: { position: 'asc' } } } } },
        },
      },
    });
    if (!report || report.job.status === 'CANCELLED') return;
    await this.database.$transaction([
      this.database.job.update({
        where: { id: report.jobId },
        data: { status: 'RUNNING', progress: 5, startedAt: new Date(), attempts: { increment: 1 } },
      }),
      this.database.report.update({ where: { id: report.id }, data: { status: 'GENERATING' } }),
    ]);
    try {
      await progress(15);
      const analysis = await this.database.analysis.findFirst({
        where: { datasetVersionId: report.datasetVersionId, status: 'COMPLETED' },
        orderBy: { createdAt: 'desc' },
        include: {
          insights: { orderBy: { rankScore: 'desc' }, take: 10 },
          anomalies: { take: 10 },
        },
      });
      const profile = report.datasetVersion.profile;
      const quality = profile?.qualityScore?.toNumber() ?? null;
      const summary = `${report.dataset.name} contains ${report.datasetVersion.rowCount ?? 0} rows across ${report.datasetVersion.columnCount ?? 0} columns${quality === null ? '' : ` with a data quality score of ${quality.toFixed(1)}`}. ${analysis?.insights[0]?.summary ?? 'No automated trend insight was available.'}`;
      const configuration = report.configuration as {
        formats: Array<'PDF' | 'CSV' | 'XLSX'>;
        includeAiExplanations?: boolean;
      };
      const ai = configuration.includeAiExplanations
        ? await this.database.aiMessage.findFirst({
            where: { role: 'ANSWER', conversation: { datasetVersionId: report.datasetVersionId } },
            orderBy: { createdAt: 'desc' },
          })
        : null;
      const content = {
        title: report.title,
        context: report.context,
        executiveSummary: summary,
        kpis: {
          rows: report.datasetVersion.rowCount,
          columns: report.datasetVersion.columnCount,
          qualityScore: quality,
        },
        charts:
          analysis?.insights
            .slice(0, 3)
            .map((item) => ({ title: item.title, evidence: item.evidence })) ?? [],
        dataQuality: profile
          ? { score: quality, dimensions: profile.qualityDimensions, issues: profile.issues }
          : null,
        trends: analysis?.insights ?? [],
        anomalies: analysis?.anomalies ?? [],
        statisticalFindings: analysis?.insights.filter((item) => item.kind === 'CORRELATION') ?? [],
        aiExplanation: ai ? { explicitlyAiGenerated: true, content: ai.content } : null,
        methodology: {
          report: 'hidata-report-v1',
          insights: analysis?.methodology ?? null,
          ranking: '45% magnitude + 35% confidence + 20% relevance',
        },
        provenance: {
          datasetId: report.datasetId,
          datasetVersionId: report.datasetVersionId,
          checksumSha256: report.datasetVersion.checksumSha256,
          generatedAt: new Date().toISOString(),
        },
      };
      await progress(40);
      for (const [index, format] of configuration.formats.entries()) {
        if (
          (await this.database.job.findUnique({ where: { id: report.jobId } }))?.status ===
          'CANCELLED'
        )
          return;
        const artifact = await this.render(format, content);
        const checksum = createHash('sha256').update(artifact.body).digest('hex');
        const key = `reports/${report.workspaceId}/${report.projectId}/${report.id}/${randomUUID()}.${format.toLowerCase()}`;
        await this.storage.putImmutable({
          key,
          body: artifact.body,
          contentType: artifact.mimeType,
          checksumSha256: checksum,
        });
        await this.database.reportArtifact.create({
          data: {
            reportId: report.id,
            format,
            storageKey: key,
            mimeType: artifact.mimeType,
            filename: `${this.filename(report.title)}.${format.toLowerCase()}`,
            sizeBytes: artifact.body.byteLength,
            checksumSha256: checksum,
          },
        });
        await progress(50 + Math.round(((index + 1) / configuration.formats.length) * 45));
      }
      await this.database.$transaction([
        this.database.report.update({
          where: { id: report.id },
          data: {
            status: 'READY',
            executiveSummary: summary,
            content: content as Prisma.InputJsonValue,
            completedAt: new Date(),
          },
        }),
        this.database.job.update({
          where: { id: report.jobId },
          data: {
            status: 'COMPLETED',
            progress: 100,
            result: { reportId: report.id },
            completedAt: new Date(),
          },
        }),
      ]);
    } catch {
      await this.database.$transaction([
        this.database.report.update({ where: { id: report.id }, data: { status: 'FAILED' } }),
        this.database.job.update({
          where: { id: report.jobId },
          data: {
            status: 'FAILED',
            errorCode: 'REPORT_GENERATION_FAILED',
            errorMessage: 'Report generation failed safely.',
            completedAt: new Date(),
          },
        }),
      ]);
      throw new Error('Report generation failed');
    }
  }

  private async render(format: 'PDF' | 'CSV' | 'XLSX', content: Record<string, unknown>) {
    if (format === 'CSV') {
      const rows = [
        ['section', 'value'],
        ['title', String(content.title)],
        ['executive_summary', String(content.executiveSummary)],
        ['provenance', JSON.stringify(content.provenance)],
      ];
      return {
        body: Buffer.from(
          rows
            .map((row) => row.map((cell) => `"${cell.replaceAll('"', '""')}"`).join(','))
            .join('\n'),
        ),
        mimeType: 'text/csv',
      };
    }
    if (format === 'XLSX') {
      const summary = [
        ['Title', content.title],
        ['Context', content.context ?? ''],
        ['Executive summary', content.executiveSummary],
        ['KPIs', JSON.stringify(content.kpis)],
        ['Provenance', JSON.stringify(content.provenance)],
      ];
      const insights: unknown[][] = [['Title', 'Kind', 'Summary', 'Evidence', 'Method']];
      for (const item of content.trends as Array<Record<string, unknown>>)
        insights.push([
          item.title,
          item.kind,
          item.summary,
          JSON.stringify(item.evidence),
          item.method,
        ]);
      return {
        body: this.xlsx([
          ['Executive Summary', summary],
          ['Insights', insights],
        ]),
        mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      };
    }
    const document = new PDFDocument({
      margin: 50,
      info: { Title: String(content.title), Author: 'HiData' },
    });
    const chunks: Buffer[] = [];
    document.on('data', (chunk: Buffer) => chunks.push(chunk));
    const done = new Promise<Buffer>((resolve) =>
      document.on('end', () => resolve(Buffer.concat(chunks))),
    );
    document.fontSize(22).text(String(content.title));
    document
      .moveDown()
      .fontSize(11)
      .text(String(content.context ?? 'Executive analytical report'));
    document.moveDown().fontSize(16).text('Executive summary');
    document.fontSize(10).text(String(content.executiveSummary));
    document.moveDown().fontSize(14).text('KPIs');
    document.fontSize(9).text(JSON.stringify(content.kpis, null, 2));
    const rankedInsights = (content.trends as Array<Record<string, unknown>>).slice(0, 5);
    if (rankedInsights.length > 0) {
      document.moveDown().fontSize(14).text('Insight priority chart');
      for (const insight of rankedInsights) {
        const score = Math.max(0, Math.min(1, Number(insight.rankScore ?? 0)));
        document.fontSize(8).text(String(insight.title ?? 'Insight'), { width: 460 });
        const y = document.y + 2;
        document.rect(50, y, 460, 8).stroke('#D1D5DB');
        document.rect(50, y, 460 * score, 8).fill('#2563EB');
        document.y = y + 13;
      }
    }
    document.moveDown().fontSize(14).text('Important trends and anomalies');
    document
      .fontSize(8)
      .text(JSON.stringify({ trends: content.trends, anomalies: content.anomalies }, null, 2));
    document.addPage().fontSize(14).text('Methodology and data provenance');
    document
      .fontSize(8)
      .text(
        JSON.stringify(
          { methodology: content.methodology, provenance: content.provenance },
          null,
          2,
        ),
      );
    document.end();
    return { body: await done, mimeType: 'application/pdf' };
  }

  private filename(value: string) {
    return (
      value
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '')
        .slice(0, 80) || 'report'
    );
  }

  private xlsx(sheets: Array<[string, unknown[][]]>): Buffer {
    const xml = (value: unknown) =>
      String(value ?? '')
        .replaceAll('&', '&amp;')
        .replaceAll('<', '&lt;')
        .replaceAll('>', '&gt;')
        .replaceAll('"', '&quot;');
    const files: Record<string, Uint8Array> = {
      '[Content_Types].xml': strToU8(
        `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>${sheets.map((_, index) => `<Override PartName="/xl/worksheets/sheet${index + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('')}</Types>`,
      ),
      '_rels/.rels': strToU8(
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>',
      ),
      'xl/workbook.xml': strToU8(
        `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>${sheets.map(([name], index) => `<sheet name="${xml(name)}" sheetId="${index + 1}" r:id="rId${index + 1}"/>`).join('')}</sheets></workbook>`,
      ),
      'xl/_rels/workbook.xml.rels': strToU8(
        `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${sheets.map((_, index) => `<Relationship Id="rId${index + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${index + 1}.xml"/>`).join('')}</Relationships>`,
      ),
    };
    for (const [index, [, rows]] of sheets.entries()) {
      files[`xl/worksheets/sheet${index + 1}.xml`] = strToU8(
        `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>${rows.map((row, rowIndex) => `<row r="${rowIndex + 1}">${row.map((cell) => `<c t="inlineStr"><is><t xml:space="preserve">${xml(cell)}</t></is></c>`).join('')}</row>`).join('')}</sheetData></worksheet>`,
      );
    }
    return Buffer.from(zipSync(files, { level: 6 }));
  }

  private serialize<T extends { artifacts: Array<{ sizeBytes: bigint }> }>(report: T) {
    return {
      ...report,
      artifacts: report.artifacts.map((artifact) => ({
        ...artifact,
        sizeBytes: artifact.sizeBytes.toString(),
      })),
    };
  }
}
