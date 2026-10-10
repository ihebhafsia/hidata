import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { z } from 'zod';

import { ApiHttpException } from '../common/api-http-exception';
import type { ApiEnvironment } from '../config/environment';
import { currentTelemetryContext, currentTraceparent } from '../common/request-id';

const sheetMetadataSchema = z.object({
  name: z.string(),
  row_count: z.number().int().nonnegative(),
  column_count: z.number().int().nonnegative(),
  columns: z.array(z.string()),
});

const inspectionSchema = z.object({
  file_type: z.enum(['CSV', 'XLSX']),
  mime_type: z.string().min(1),
  size_bytes: z.number().int().positive(),
  sha256: z.string().regex(/^[0-9a-f]{64}$/),
  row_count: z.number().int().nonnegative(),
  column_count: z.number().int().nonnegative(),
  columns: z.array(z.string()),
  sheet_names: z.array(z.string()),
  sheets: z.array(sheetMetadataSchema),
});

const upstreamErrorSchema = z.object({
  error: z.object({
    code: z.string(),
    message: z.string(),
  }),
});

export type FileInspection = z.output<typeof inspectionSchema>;

const finitePercentageSchema = z.number().finite().min(0).max(100);
const jsonScalarSchema = z.union([z.string(), z.number().finite(), z.boolean(), z.null()]);
const inferredTypeSchema = z.enum([
  'EMPTY',
  'BOOLEAN',
  'INTEGER',
  'NUMBER',
  'DATE',
  'DATETIME',
  'STRING',
]);

const qualityDimensionSchema = z
  .object({
    score: finitePercentageSchema,
    issue_count: z.number().int().nonnegative(),
    explanation: z.string().min(1),
  })
  .strict();

const qualitySchema = z
  .object({
    score: finitePercentageSchema,
    formula: z.string().min(1),
    weights: z
      .object({
        completeness: z.number().finite().min(0).max(1),
        validity: z.number().finite().min(0).max(1),
        uniqueness: z.number().finite().min(0).max(1),
        consistency: z.number().finite().min(0).max(1),
      })
      .strict(),
    dimensions: z
      .object({
        completeness: qualityDimensionSchema,
        validity: qualityDimensionSchema,
        uniqueness: qualityDimensionSchema,
        consistency: qualityDimensionSchema,
      })
      .strict(),
  })
  .strict()
  .superRefine((quality, context) => {
    const dimensionNames = ['completeness', 'validity', 'uniqueness', 'consistency'] as const;
    const weightTotal = dimensionNames.reduce((total, name) => total + quality.weights[name], 0);
    if (Math.abs(weightTotal - 1) > 0.000_001) {
      context.addIssue({
        code: 'custom',
        message: 'Quality weights must sum to 1.',
        path: ['weights'],
      });
    }
    const calculatedScore = dimensionNames.reduce(
      (total, name) => total + quality.weights[name] * quality.dimensions[name].score,
      0,
    );
    if (Math.abs(calculatedScore - quality.score) > 0.011) {
      context.addIssue({
        code: 'custom',
        message: 'Quality score does not match its weighted dimensions.',
        path: ['score'],
      });
    }
  });

const numericDistributionSchema = z
  .object({
    kind: z.literal('NUMERIC'),
    denominator: z.number().int().nonnegative(),
    buckets: z.array(
      z
        .object({
          lower: z.number().finite(),
          upper: z.number().finite(),
          count: z.number().int().nonnegative(),
        })
        .strict()
        .refine((bucket) => bucket.upper >= bucket.lower, {
          message: 'Distribution bucket upper bound must not be below its lower bound.',
        }),
    ),
  })
  .strict()
  .refine(
    (distribution) =>
      distribution.buckets.reduce((total, bucket) => total + bucket.count, 0) ===
      distribution.denominator,
    { message: 'Numeric distribution counts must sum to its denominator.' },
  );

const categoricalDistributionSchema = z
  .object({
    kind: z.literal('CATEGORICAL'),
    denominator: z.number().int().nonnegative(),
    values: z.array(
      z
        .object({
          value: jsonScalarSchema,
          count: z.number().int().nonnegative(),
          percentage: finitePercentageSchema,
        })
        .strict(),
    ),
    truncated: z.boolean(),
  })
  .strict()
  .refine((distribution) => {
    const representedCount = distribution.values.reduce((total, value) => total + value.count, 0);
    return distribution.truncated
      ? representedCount <= distribution.denominator
      : representedCount === distribution.denominator;
  }, 'Categorical distribution counts must agree with its denominator.');

const distributionSchema = z.discriminatedUnion('kind', [
  numericDistributionSchema,
  categoricalDistributionSchema,
]);

const datasetIssueSchema = z
  .object({
    code: z.string().min(1),
    severity: z.enum(['INFO', 'WARNING', 'ERROR']),
    message: z.string().min(1),
    column: z.string().nullable().optional(),
    count: z.number().int().nonnegative().nullable().optional(),
    percentage: finitePercentageSchema.nullable().optional(),
  })
  .strict();

const datasetColumnProfileSchema = z
  .object({
    name: z.string().min(1).max(255),
    position: z.number().int().nonnegative(),
    inferred_type: inferredTypeSchema,
    null_count: z.number().int().nonnegative(),
    null_percentage: finitePercentageSchema,
    unique_count: z.number().int().nonnegative(),
    cardinality: z.number().finite().min(0).max(1),
    min_value: jsonScalarSchema,
    max_value: jsonScalarSchema,
    mean: z.number().finite().nullable(),
    median: z.number().finite().nullable(),
    standard_deviation: z.number().finite().nonnegative().nullable(),
    sample_values: z.array(jsonScalarSchema).max(20),
    type_inconsistency_count: z.number().int().nonnegative(),
    type_inconsistency_percentage: finitePercentageSchema,
    type_distribution: z.partialRecord(inferredTypeSchema, z.number().int().nonnegative()),
    distribution: distributionSchema.nullable(),
  })
  .strict();

const datasetProfileSchema = z
  .object({
    file_type: z.enum(['CSV', 'XLSX']),
    profiled_sheet: z.string().min(1).nullable(),
    available_sheets: z.array(z.string().min(1)),
    row_count: z.number().int().nonnegative(),
    column_count: z.number().int().nonnegative(),
    duplicate_row_count: z.number().int().nonnegative(),
    duplicate_row_percentage: finitePercentageSchema,
    quality: qualitySchema,
    issues: z.array(datasetIssueSchema),
    columns: z.array(datasetColumnProfileSchema),
  })
  .strict()
  .superRefine((profile, context) => {
    if (profile.columns.length !== profile.column_count) {
      context.addIssue({
        code: 'custom',
        message: 'Column details must match column_count.',
        path: ['columns'],
      });
    }
    if (profile.duplicate_row_count > profile.row_count) {
      context.addIssue({
        code: 'custom',
        message: 'Duplicate row count cannot exceed row count.',
        path: ['duplicate_row_count'],
      });
    }
    if (profile.row_count === 0 && profile.duplicate_row_percentage !== 0) {
      context.addIssue({
        code: 'custom',
        message: 'An empty dataset must have a zero duplicate percentage.',
        path: ['duplicate_row_percentage'],
      });
    }
    const positions = profile.columns.map((column) => column.position);
    if (positions.some((position, index) => position !== index)) {
      context.addIssue({
        code: 'custom',
        message: 'Column positions must be unique, ordered, and zero-based.',
        path: ['columns'],
      });
    }
    for (const [index, column] of profile.columns.entries()) {
      if (
        column.null_count > profile.row_count ||
        column.unique_count > profile.row_count ||
        column.type_inconsistency_count > profile.row_count
      ) {
        context.addIssue({
          code: 'custom',
          message: 'Column counts cannot exceed the dataset row count.',
          path: ['columns', index],
        });
      }
      const typedValueCount = Object.values(column.type_distribution).reduce(
        (total, count) => total + count,
        0,
      );
      if (typedValueCount !== profile.row_count) {
        context.addIssue({
          code: 'custom',
          message: 'Column type counts must sum to the dataset row count.',
          path: ['columns', index, 'type_distribution'],
        });
      }
    }
  });

export type DatasetProfileResult = z.output<typeof datasetProfileSchema>;

const cleaningResultSchema = z.object({
  columns: z.array(z.string()),
  before_rows: z.array(z.array(z.string())).max(10),
  after_rows: z.array(z.array(z.string())).max(10),
  row_count: z.number().int().nonnegative(),
  operations: z.array(
    z.object({
      operation: z.record(z.string(), z.unknown()),
      affected_column: z.string().nullable(),
      estimated_affected_rows: z.number().int().nonnegative(),
      affected_rows: z.number().int().nonnegative(),
    }),
  ),
  output_csv: z.string().nullable(),
});
export type CleaningResult = z.output<typeof cleaningResultSchema>;

const queryResultSchema = z.object({
  columns: z.array(z.string()),
  rows: z.array(z.array(z.unknown())),
  row_count: z.number().int().nonnegative(),
  truncated: z.boolean(),
  duration_ms: z.number().int().nonnegative(),
  executed_sql: z.string(),
});
export type QueryResult = z.output<typeof queryResultSchema>;

const statisticsResultSchema = z.object({
  input_columns: z.array(z.string()).min(1),
  row_count: z.number().int().nonnegative(),
  methodology: z.record(z.string(), z.string()),
  columns: z.array(
    z.object({
      column: z.string(),
      row_count: z.number().int().nonnegative(),
      valid_count: z.number().int().nonnegative(),
      missing_count: z.number().int().nonnegative(),
      invalid_count: z.number().int().nonnegative(),
      missing_policy: z.string(),
      mean: z.number().finite(),
      median: z.number().finite(),
      mode: z.array(z.number().finite()),
      mode_frequency: z.number().int().positive(),
      variance: z.number().finite().nonnegative().nullable(),
      standard_deviation: z.number().finite().nonnegative().nullable(),
      minimum: z.number().finite(),
      maximum: z.number().finite(),
      quartiles: z.object({ q1: z.number(), q2: z.number(), q3: z.number() }),
      percentiles: z.record(z.string(), z.number().finite()),
      iqr: z.number().finite().nonnegative(),
      histogram: z.array(
        z.object({ lower: z.number(), upper: z.number(), count: z.number().int() }),
      ),
      outlier_method: z.string(),
      outlier_fences: z.object({ lower: z.number(), upper: z.number() }),
      outliers: z.array(
        z.object({
          row: z.number().int().positive(),
          value: z.number(),
          z_score: z.number().nullable(),
        }),
      ),
      z_score_method: z.string(),
    }),
  ),
  relationships: z.array(
    z.object({
      column_x: z.string(),
      column_y: z.string(),
      count: z.number().int().nonnegative(),
      covariance: z.number().finite().nullable(),
      correlation: z.number().finite().min(-1).max(1).nullable(),
    }),
  ),
});
export type StatisticsResult = z.output<typeof statisticsResultSchema>;

const insightsResultSchema = z.object({
  row_count: z.number().int().nonnegative(),
  inputs: z.record(z.string(), z.unknown()),
  insights: z.array(
    z.object({
      kind: z.string(),
      title: z.string(),
      summary: z.string(),
      rank_score: z.number().finite().min(0).max(100),
      rank_formula: z.string(),
      magnitude: z.number().finite().nonnegative(),
      confidence: z.number().finite().min(0).max(1),
      business_relevance: z.number().finite().min(0).max(1),
      evidence: z.record(z.string(), z.unknown()),
      method: z.string(),
    }),
  ),
  anomalies: z.array(
    z.object({
      kind: z.string(),
      column: z.string(),
      period: z.string().nullable().optional(),
      value: z.number().finite(),
      expected: z.number().finite().nullable().optional(),
      z_score: z.number().finite().nullable().optional(),
      method: z.string(),
      evidence: z.record(z.string(), z.unknown()),
    }),
  ),
  forecasts: z.array(
    z.object({
      column: z.string(),
      forecast: z.array(
        z.object({
          step: z.number().int().positive(),
          estimate: z.number().finite(),
          lower: z.number().finite(),
          upper: z.number().finite(),
        }),
      ),
      confidence: z.number().finite().min(0).max(1),
      uncertainty: z.record(z.string(), z.unknown()),
      method: z.string(),
      historical_context: z.record(z.string(), z.unknown()),
      disclaimer: z.string(),
    }),
  ),
  relationships: z.array(z.record(z.string(), z.unknown())),
  methodology: z.string(),
});
export type InsightsResult = z.output<typeof insightsResultSchema>;

const SAFE_INSPECTION_ERROR_CODES = new Set([
  'EMPTY_FILE',
  'FILE_TOO_LARGE',
  'MALFORMED_CSV',
  'MALFORMED_XLSX',
  'CSV_LIMIT_EXCEEDED',
  'XLSX_LIMIT_EXCEEDED',
  'UNSAFE_XLSX_ARCHIVE',
  'UNSAFE_XLSX_CONTENT',
  'UNSUPPORTED_FILE_CONTENT',
]);

@Injectable()
export class AnalyticsClientService {
  private readonly baseUrl: URL;

  public constructor(
    @Inject(ConfigService) private readonly config: ConfigService<ApiEnvironment, true>,
  ) {
    this.baseUrl = new URL(config.get('ANALYTICS_URL', { infer: true }));
  }

  public async ping(): Promise<void> {
    const response = await this.fetch('/health/ready');
    if (!response.ok) throw new Error('Analytics is not ready');
  }

  public async inspect(body: Buffer, filename: string): Promise<FileInspection> {
    const form = new FormData();
    const bytes = Uint8Array.from(body);
    form.append('file', new Blob([bytes], { type: 'application/octet-stream' }), filename);
    const response = await this.fetch('/internal/files/inspect', {
      method: 'POST',
      body: form,
      headers: {
        'X-Service-Token': this.config.get('ANALYTICS_SERVICE_TOKEN', { infer: true }),
      },
    });

    const payload: unknown = await response.json().catch(() => null);
    if (!response.ok) {
      const upstream = upstreamErrorSchema.safeParse(payload);
      if (
        upstream.success &&
        SAFE_INSPECTION_ERROR_CODES.has(upstream.data.error.code) &&
        [
          HttpStatus.PAYLOAD_TOO_LARGE,
          HttpStatus.UNSUPPORTED_MEDIA_TYPE,
          HttpStatus.UNPROCESSABLE_ENTITY,
        ].includes(response.status)
      ) {
        throw new ApiHttpException(
          response.status,
          upstream.data.error.code,
          upstream.data.error.message,
        );
      }
      throw new ApiHttpException(
        HttpStatus.SERVICE_UNAVAILABLE,
        'FILE_INSPECTION_UNAVAILABLE',
        'File inspection is temporarily unavailable.',
      );
    }

    const parsed = inspectionSchema.safeParse(payload);
    if (!parsed.success) {
      throw new ApiHttpException(
        HttpStatus.BAD_GATEWAY,
        'INVALID_FILE_INSPECTION_RESPONSE',
        'File inspection returned an invalid response.',
      );
    }
    return parsed.data;
  }

  public async profile(body: Buffer, filename: string): Promise<DatasetProfileResult> {
    const form = new FormData();
    const bytes = Uint8Array.from(body);
    form.append('file', new Blob([bytes], { type: 'application/octet-stream' }), filename);
    const response = await this.fetch('/internal/files/profile', {
      method: 'POST',
      body: form,
      headers: {
        'X-Service-Token': this.config.get('ANALYTICS_SERVICE_TOKEN', { infer: true }),
      },
    });

    const payload: unknown = await response.json().catch(() => null);
    if (!response.ok) {
      throw new ApiHttpException(
        HttpStatus.SERVICE_UNAVAILABLE,
        'DATASET_PROFILING_UNAVAILABLE',
        'Dataset profiling is temporarily unavailable.',
      );
    }

    const parsed = datasetProfileSchema.safeParse(payload);
    if (!parsed.success) {
      throw new ApiHttpException(
        HttpStatus.BAD_GATEWAY,
        'INVALID_DATASET_PROFILE_RESPONSE',
        'Dataset profiling returned an invalid response.',
      );
    }
    return parsed.data;
  }

  public async clean(
    body: Buffer,
    filename: string,
    operations: unknown[],
    apply: boolean,
  ): Promise<CleaningResult> {
    const form = new FormData();
    form.append('file', new Blob([Uint8Array.from(body)]), filename);
    form.append('plan', JSON.stringify(operations));
    const response = await this.fetch(
      apply ? '/internal/files/cleaning/apply' : '/internal/files/cleaning/preview',
      {
        method: 'POST',
        body: form,
        headers: {
          'X-Service-Token': this.config.get('ANALYTICS_SERVICE_TOKEN', { infer: true }),
        },
      },
    );
    const payload: unknown = await response.json().catch(() => null);
    if (!response.ok) {
      const upstream = upstreamErrorSchema.safeParse(payload);
      throw new ApiHttpException(
        response.status >= 400 && response.status < 500
          ? response.status
          : HttpStatus.SERVICE_UNAVAILABLE,
        upstream.success ? upstream.data.error.code : 'DATASET_CLEANING_FAILED',
        upstream.success
          ? upstream.data.error.message
          : 'Dataset cleaning is temporarily unavailable.',
      );
    }
    const parsed = cleaningResultSchema.safeParse(payload);
    if (!parsed.success) {
      throw new ApiHttpException(
        HttpStatus.BAD_GATEWAY,
        'INVALID_CLEANING_RESPONSE',
        'Dataset cleaning returned an invalid response.',
      );
    }
    return parsed.data;
  }

  public async query(body: Buffer, filename: string, specification: unknown): Promise<QueryResult> {
    const form = new FormData();
    form.append('file', new Blob([Uint8Array.from(body)]), filename);
    form.append('specification', JSON.stringify(specification));
    const response = await this.fetch('/internal/files/query', {
      method: 'POST',
      body: form,
      headers: { 'X-Service-Token': this.config.get('ANALYTICS_SERVICE_TOKEN', { infer: true }) },
    });
    const payload: unknown = await response.json().catch(() => null);
    if (!response.ok) {
      const upstream = upstreamErrorSchema.safeParse(payload);
      throw new ApiHttpException(
        response.status >= 400 && response.status < 500
          ? response.status
          : HttpStatus.SERVICE_UNAVAILABLE,
        upstream.success ? upstream.data.error.code : 'QUERY_ENGINE_UNAVAILABLE',
        upstream.success
          ? upstream.data.error.message
          : 'The query engine is temporarily unavailable.',
      );
    }
    const parsed = queryResultSchema.safeParse(payload);
    if (!parsed.success)
      throw new ApiHttpException(
        HttpStatus.BAD_GATEWAY,
        'INVALID_QUERY_RESPONSE',
        'The query engine returned an invalid response.',
      );
    return parsed.data;
  }

  public async statistics(
    body: Buffer,
    filename: string,
    specification: unknown,
  ): Promise<StatisticsResult> {
    const form = new FormData();
    form.append('file', new Blob([Uint8Array.from(body)]), filename);
    form.append('specification', JSON.stringify(specification));
    const response = await this.fetch('/internal/files/statistics', {
      method: 'POST',
      body: form,
      headers: { 'X-Service-Token': this.config.get('ANALYTICS_SERVICE_TOKEN', { infer: true }) },
    });
    const payload: unknown = await response.json().catch(() => null);
    if (!response.ok) {
      const upstream = upstreamErrorSchema.safeParse(payload);
      throw new ApiHttpException(
        response.status >= 400 && response.status < 500
          ? response.status
          : HttpStatus.SERVICE_UNAVAILABLE,
        upstream.success ? upstream.data.error.code : 'STATISTICS_ENGINE_UNAVAILABLE',
        upstream.success
          ? upstream.data.error.message
          : 'The statistics engine is temporarily unavailable.',
      );
    }
    const parsed = statisticsResultSchema.safeParse(payload);
    if (!parsed.success) {
      throw new ApiHttpException(
        HttpStatus.BAD_GATEWAY,
        'INVALID_STATISTICS_RESPONSE',
        'The statistics engine returned an invalid response.',
      );
    }
    return parsed.data;
  }

  public async insights(
    body: Buffer,
    filename: string,
    specification: unknown,
  ): Promise<InsightsResult> {
    const form = new FormData();
    form.append('file', new Blob([Uint8Array.from(body)]), filename);
    form.append('specification', JSON.stringify(specification));
    const response = await this.fetch('/internal/files/insights', {
      method: 'POST',
      body: form,
      headers: { 'X-Service-Token': this.config.get('ANALYTICS_SERVICE_TOKEN', { infer: true }) },
    });
    const payload: unknown = await response.json().catch(() => null);
    if (!response.ok) {
      const upstream = upstreamErrorSchema.safeParse(payload);
      throw new ApiHttpException(
        response.status >= 400 && response.status < 500
          ? response.status
          : HttpStatus.SERVICE_UNAVAILABLE,
        upstream.success ? upstream.data.error.code : 'INSIGHTS_ENGINE_UNAVAILABLE',
        upstream.success
          ? upstream.data.error.message
          : 'The insights engine is temporarily unavailable.',
      );
    }
    const parsed = insightsResultSchema.safeParse(payload);
    if (!parsed.success)
      throw new ApiHttpException(
        HttpStatus.BAD_GATEWAY,
        'INVALID_INSIGHTS_RESPONSE',
        'The insights engine returned an invalid response.',
      );
    return parsed.data;
  }

  private async fetch(path: string, init?: RequestInit): Promise<Response> {
    try {
      const context = currentTelemetryContext();
      const headers = new Headers(init?.headers);
      if (context) headers.set('X-Request-ID', context.requestId);
      const traceparent = currentTraceparent();
      if (traceparent) headers.set('traceparent', traceparent);
      return await fetch(new URL(path, this.baseUrl), {
        ...init,
        headers,
        signal: AbortSignal.timeout(
          this.config.get('ANALYTICS_REQUEST_TIMEOUT_MS', { infer: true }),
        ),
      });
    } catch {
      throw new ApiHttpException(
        HttpStatus.SERVICE_UNAVAILABLE,
        'ANALYTICS_UNAVAILABLE',
        'The analytics service is temporarily unavailable.',
      );
    }
  }
}
