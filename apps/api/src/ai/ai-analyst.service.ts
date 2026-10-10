import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import { Prisma } from '@hidata/database';

import { ApiHttpException } from '../common/api-http-exception';
import { DashboardsService } from '../dashboards/dashboards.service';
import { DatasetsService } from '../datasets/datasets.service';
import { DatabaseService } from '../infrastructure/database.service';
import {
  AI_PROVIDER,
  analyticalPlanSchema,
  type AiProvider,
  type AnalyticalPlan,
  type DatasetSchema,
  type ProviderResult,
} from './ai.contracts';
import type { AskAiDto } from './ai.dto';

@Injectable()
export class AiAnalystService {
  public constructor(
    @Inject(DatabaseService) private readonly database: DatabaseService,
    @Inject(DatasetsService) private readonly datasets: DatasetsService,
    @Inject(DashboardsService) private readonly dashboards: DashboardsService,
    @Inject(AI_PROVIDER) private readonly provider: AiProvider,
  ) {}

  public async ask(
    workspaceId: string,
    projectId: string,
    datasetId: string,
    userId: string,
    input: AskAiDto,
  ) {
    const schema = await this.schema(workspaceId, projectId, datasetId, input.datasetVersionId);
    const conversation = input.conversationId
      ? await this.requireConversation(
          input.conversationId,
          workspaceId,
          projectId,
          datasetId,
          userId,
          input.datasetVersionId,
        )
      : await this.database.aiConversation.create({
          data: {
            workspaceId,
            projectId,
            datasetId,
            datasetVersionId: input.datasetVersionId,
            userId,
            title: input.question.slice(0, 200),
          },
        });
    await this.database.aiMessage.create({
      data: {
        conversationId: conversation.id,
        role: 'QUESTION',
        content: { question: input.question },
      },
    });
    const planned = await this.recordUsage(workspaceId, userId, 'PLAN', () =>
      this.provider.plan(input.question, schema),
    );
    const plan = analyticalPlanSchema.parse(planned.value);
    this.validatePlan(plan, schema);
    if (plan.status === 'CLARIFICATION') {
      const response = {
        conversationId: conversation.id,
        clarificationRequired: true,
        clarification: plan.clarification,
        answer: null,
        supportingNumbers: null,
        dataset: { id: datasetId, versionId: schema.versionId, checksum: schema.checksum },
        method: { intent: plan.intent, tool: null, query: null },
        visualization: null,
      };
      const message = await this.database.aiMessage.create({
        data: {
          conversationId: conversation.id,
          role: 'ANSWER',
          content: response as Prisma.InputJsonValue,
        },
      });
      return { ...response, messageId: message.id };
    }
    const execution = await this.execute(plan, schema, workspaceId, projectId, datasetId, userId);
    const explained = await this.recordUsage(workspaceId, userId, 'EXPLAIN', () =>
      this.provider.explain(input.question, plan, execution.supportingNumbers),
    );
    const answer = this.grounded(explained.value, execution.supportingNumbers)
      ? explained.value
      : 'The explanation was withheld because it contained numbers not present in the deterministic result. Review the supporting numbers below.';
    const response = {
      conversationId: conversation.id,
      clarificationRequired: false,
      clarification: null,
      answer,
      supportingNumbers: execution.supportingNumbers,
      dataset: { id: datasetId, versionId: schema.versionId, checksum: schema.checksum },
      method: {
        intent: plan.intent,
        tool: plan.tool,
        query: execution.query,
        methodology: execution.methodology,
      },
      visualization: plan.chart,
    };
    const message = await this.database.aiMessage.create({
      data: {
        conversationId: conversation.id,
        role: 'ANSWER',
        content: response as Prisma.InputJsonValue,
      },
    });
    return { ...response, messageId: message.id };
  }

  public async conversations(
    workspaceId: string,
    projectId: string,
    datasetId: string,
    userId: string,
  ) {
    return this.database.aiConversation.findMany({
      where: { workspaceId, projectId, datasetId, userId },
      orderBy: { updatedAt: 'desc' },
      take: 50,
      include: { messages: { orderBy: { createdAt: 'asc' }, take: 100 } },
    });
  }

  public async addChart(
    workspaceId: string,
    projectId: string,
    datasetId: string,
    userId: string,
    messageId: string,
    dashboardId: string,
  ) {
    const message = await this.database.aiMessage.findFirst({
      where: {
        id: messageId,
        role: 'ANSWER',
        conversation: { workspaceId, projectId, datasetId, userId },
      },
      include: { conversation: true },
    });
    if (!message)
      throw new ApiHttpException(
        HttpStatus.NOT_FOUND,
        'AI_MESSAGE_NOT_FOUND',
        'AI analysis message not found.',
      );
    const content = message.content as Record<string, unknown>;
    const chart = content.visualization as {
      type: string;
      title: string;
      dimensions: string[];
      metrics: unknown[];
    } | null;
    const method = content.method as {
      query?: { filters?: unknown[]; sorts?: unknown[]; limit?: number };
    };
    if (!chart)
      throw new ApiHttpException(
        HttpStatus.UNPROCESSABLE_ENTITY,
        'AI_CHART_NOT_AVAILABLE',
        'This answer has no chart specification.',
      );
    return this.dashboards.addWidget(workspaceId, projectId, dashboardId, {
      datasetId,
      datasetVersionId: message.conversation.datasetVersionId,
      type: chart.type,
      title: chart.title,
      configuration: {
        dimensions: chart.dimensions,
        metrics: chart.metrics,
        filters: method.query?.filters ?? [],
        sorting: method.query?.sorts ?? [],
        labels: { showLegend: true },
        limit: method.query?.limit ?? 100,
      },
    });
  }

  private async execute(
    plan: AnalyticalPlan,
    schema: DatasetSchema,
    workspaceId: string,
    projectId: string,
    datasetId: string,
    userId: string,
  ) {
    if (plan.tool === 'describe_dataset')
      return {
        supportingNumbers: {
          rowCount: schema.rowCount,
          columnCount: schema.columns.length,
          columns: schema.columns.map(({ name, type }) => ({ name, type })),
        },
        query: null,
        methodology: 'Persisted dataset profile; dataset cell values were not sent to the planner.',
      };
    if (plan.tool === 'describe_column') {
      const column = schema.columns.find((item) => item.name === plan.columns[0])!;
      return {
        supportingNumbers: column,
        query: null,
        methodology: 'Persisted column profile metadata.',
      };
    }
    if (plan.tool === 'calculate_statistic') {
      const result = await this.datasets.statistics(workspaceId, projectId, datasetId, {
        datasetVersionId: schema.versionId,
        columns: plan.statistic_columns,
      });
      return {
        supportingNumbers: result,
        query: { tool: 'calculate_statistic', columns: plan.statistic_columns },
        methodology: result.methodology,
      };
    }
    const visual = plan.visual_query!;
    const specification = {
      mode: 'VISUAL',
      visual: {
        select: visual.select,
        filters: visual.filters,
        sorts: visual.sorts,
        group_by: visual.group_by,
        aggregations: visual.aggregations.map((metric) => ({
          function: metric.aggregation,
          ...(metric.column ? { column: metric.column } : {}),
          alias: metric.label,
        })),
        limit: visual.limit,
      },
    };
    const result = await this.datasets.executeQuery(
      workspaceId,
      projectId,
      datasetId,
      userId,
      'VISUAL',
      schema.versionId,
      specification,
    );
    return {
      supportingNumbers: {
        columns: result.columns,
        rows: result.rows,
        row_count: result.row_count,
        truncated: result.truncated,
        duration_ms: result.duration_ms,
      },
      query: plan.visual_query,
      methodology: 'Constrained visual query executed deterministically by DuckDB.',
    };
  }

  private async schema(
    workspaceId: string,
    projectId: string,
    datasetId: string,
    versionId: string,
  ): Promise<DatasetSchema> {
    const version = await this.database.datasetVersion.findFirst({
      where: { id: versionId, dataset: { id: datasetId, workspaceId, projectId } },
      include: {
        dataset: true,
        profile: { include: { columns: { orderBy: { position: 'asc' } } } },
      },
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
    return {
      name: version.dataset.name,
      versionId: version.id,
      checksum: version.checksumSha256,
      rowCount: version.rowCount,
      columns: version.profile.columns.map((column) => ({
        name: column.name,
        type: column.inferredType,
        minimum: column.minValue,
        maximum: column.maxValue,
      })),
    };
  }

  private validatePlan(plan: AnalyticalPlan, schema: DatasetSchema) {
    const known = new Set(schema.columns.map((column) => column.name));
    const referenced = [
      ...plan.columns,
      ...plan.statistic_columns,
      ...(plan.visual_query?.select ?? []),
      ...(plan.visual_query?.group_by ?? []),
      ...(plan.visual_query?.filters.map((item) => item.column) ?? []),
      ...(plan.visual_query?.sorts.map((item) => item.column) ?? []),
      ...(plan.visual_query?.aggregations.flatMap((item) => (item.column ? [item.column] : [])) ??
        []),
    ];
    if (referenced.some((column) => !known.has(column)))
      throw new ApiHttpException(
        HttpStatus.UNPROCESSABLE_ENTITY,
        'AI_PLAN_INVALID',
        'The analytical plan referenced an unknown column.',
      );
  }

  private async requireConversation(
    id: string,
    workspaceId: string,
    projectId: string,
    datasetId: string,
    userId: string,
    versionId: string,
  ) {
    const conversation = await this.database.aiConversation.findFirst({
      where: { id, workspaceId, projectId, datasetId, userId, datasetVersionId: versionId },
    });
    if (!conversation)
      throw new ApiHttpException(
        HttpStatus.NOT_FOUND,
        'AI_CONVERSATION_NOT_FOUND',
        'Conversation not found.',
      );
    return conversation;
  }

  private async recordUsage<T>(
    workspaceId: string,
    userId: string,
    purpose: string,
    operation: () => Promise<ProviderResult<T>>,
  ) {
    const started = Date.now();
    try {
      const result = await operation();
      await this.database.aiUsageLog.create({
        data: {
          workspaceId,
          userId,
          provider: result.provider,
          model: result.model,
          purpose,
          inputTokens: result.inputTokens ?? null,
          outputTokens: result.outputTokens ?? null,
          latencyMs: result.latencyMs,
          status: 'SUCCEEDED',
        },
      });
      return result;
    } catch (error) {
      await this.database.aiUsageLog
        .create({
          data: {
            workspaceId,
            userId,
            provider: 'configured-provider',
            model: 'unknown',
            purpose,
            latencyMs: Date.now() - started,
            status: 'FAILED',
          },
        })
        .catch(() => undefined);
      throw error;
    }
  }

  private grounded(answer: string, result: unknown) {
    const available = new Set((JSON.stringify(result).match(/-?\d+(?:\.\d+)?/g) ?? []).map(Number));
    return (answer.match(/-?\d+(?:\.\d+)?/g) ?? []).every((value) => available.has(Number(value)));
  }
}
