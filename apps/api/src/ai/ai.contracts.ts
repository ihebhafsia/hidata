import { z } from 'zod';

export const filterSchema = z
  .object({
    column: z.string().min(1),
    operator: z.enum([
      'EQ',
      'NE',
      'GT',
      'GTE',
      'LT',
      'LTE',
      'CONTAINS',
      'STARTS_WITH',
      'IS_NULL',
      'NOT_NULL',
      'BETWEEN',
    ]),
    value: z.union([z.string(), z.number(), z.boolean(), z.null()]).optional(),
    second_value: z.union([z.string(), z.number(), z.null()]).optional(),
  })
  .strict();
export const metricSchema = z
  .object({
    column: z.string().nullable().optional(),
    aggregation: z.enum(['COUNT', 'SUM', 'AVG', 'MIN', 'MAX', 'MEDIAN']),
    label: z.string().min(1).max(100),
  })
  .strict();
export const analyticalPlanSchema = z
  .object({
    status: z.enum(['READY', 'CLARIFICATION']),
    clarification: z.string().nullable(),
    intent: z.string().min(1),
    tool: z.enum(['describe_dataset', 'describe_column', 'run_safe_query', 'calculate_statistic']),
    columns: z.array(z.string()).max(20),
    visual_query: z
      .object({
        select: z.array(z.string()),
        filters: z.array(filterSchema),
        sorts: z.array(z.object({ column: z.string(), direction: z.enum(['ASC', 'DESC']) })),
        group_by: z.array(z.string()),
        aggregations: z.array(metricSchema),
        limit: z.number().int().min(1).max(1000),
      })
      .strict()
      .nullable(),
    statistic_columns: z.array(z.string()).max(20),
    chart: z
      .object({
        type: z.enum([
          'KPI',
          'TABLE',
          'LINE',
          'BAR',
          'AREA',
          'PIE',
          'DONUT',
          'SCATTER',
          'HISTOGRAM',
          'HEATMAP',
        ]),
        title: z.string(),
        dimensions: z.array(z.string()),
        metrics: z.array(metricSchema),
      })
      .strict()
      .nullable(),
  })
  .strict();
export type AnalyticalPlan = z.output<typeof analyticalPlanSchema>;

export interface SchemaColumn {
  name: string;
  type: string;
  minimum: unknown;
  maximum: unknown;
}
export interface DatasetSchema {
  name: string;
  versionId: string;
  checksum: string;
  rowCount: number | null;
  columns: SchemaColumn[];
}
export interface ProviderResult<T> {
  value: T;
  provider: string;
  model: string;
  inputTokens?: number;
  outputTokens?: number;
  latencyMs: number;
}
export interface AiProvider {
  plan(question: string, schema: DatasetSchema): Promise<ProviderResult<AnalyticalPlan>>;
  explain(question: string, plan: AnalyticalPlan, result: unknown): Promise<ProviderResult<string>>;
}
export const AI_PROVIDER = Symbol('AI_PROVIDER');
