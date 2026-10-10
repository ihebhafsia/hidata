import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import { Prisma } from '@hidata/database';
import { z } from 'zod';

import { ApiHttpException } from '../common/api-http-exception';
import { DatasetsService } from '../datasets/datasets.service';
import { DatabaseService } from '../infrastructure/database.service';
import type {
  CreateDashboardDto,
  CreateWidgetDto,
  DashboardLayoutDto,
  UpdateDashboardDto,
  UpdateWidgetDto,
} from './dashboard.dto';

const filterSchema = z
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
const configurationSchema = z
  .object({
    dimensions: z.array(z.string().min(1)).max(2).default([]),
    metrics: z
      .array(
        z
          .object({
            column: z.string().min(1).nullable().optional(),
            aggregation: z.enum(['COUNT', 'SUM', 'AVG', 'MIN', 'MAX', 'MEDIAN']),
            label: z.string().max(100).optional(),
          })
          .strict(),
      )
      .max(5)
      .default([]),
    filters: z.array(filterSchema).max(20).default([]),
    sorting: z
      .array(z.object({ column: z.string(), direction: z.enum(['ASC', 'DESC']) }).strict())
      .max(5)
      .default([]),
    labels: z
      .object({
        x: z.string().max(100).optional(),
        y: z.string().max(100).optional(),
        showLegend: z.boolean().optional(),
      })
      .strict()
      .default({}),
    limit: z.number().int().min(1).max(1000).default(100),
  })
  .strict();

@Injectable()
export class DashboardsService {
  public constructor(
    @Inject(DatabaseService) private readonly database: DatabaseService,
    @Inject(DatasetsService) private readonly datasets: DatasetsService,
  ) {}

  public async list(workspaceId: string, projectId: string) {
    await this.requireProject(workspaceId, projectId);
    return this.database.dashboard.findMany({
      where: { workspaceId, projectId },
      orderBy: { updatedAt: 'desc' },
      include: { _count: { select: { widgets: true } } },
      take: 100,
    });
  }

  public async create(
    workspaceId: string,
    projectId: string,
    userId: string,
    input: CreateDashboardDto,
  ) {
    await this.requireProject(workspaceId, projectId);
    return this.database.dashboard.create({
      data: {
        workspaceId,
        projectId,
        createdById: userId,
        name: input.name.trim(),
        description: input.description?.trim() || null,
      },
      include: { widgets: true },
    });
  }

  public async get(workspaceId: string, projectId: string, dashboardId: string) {
    const dashboard = await this.database.dashboard.findFirst({
      where: { id: dashboardId, workspaceId, projectId },
      include: { widgets: { orderBy: [{ position: 'asc' }, { createdAt: 'asc' }] } },
    });
    if (!dashboard)
      throw new ApiHttpException(
        HttpStatus.NOT_FOUND,
        'DASHBOARD_NOT_FOUND',
        'Dashboard not found.',
      );
    return dashboard;
  }

  public async update(
    workspaceId: string,
    projectId: string,
    dashboardId: string,
    input: UpdateDashboardDto,
  ) {
    await this.get(workspaceId, projectId, dashboardId);
    if (input.filters) input.filters.forEach((filter) => filterSchema.parse(filter));
    return this.database.dashboard.update({
      where: { id: dashboardId },
      data: {
        ...(input.name === undefined ? {} : { name: input.name.trim() }),
        ...(input.description === undefined
          ? {}
          : { description: input.description.trim() || null }),
        ...(input.filters === undefined ? {} : { filters: input.filters as Prisma.InputJsonValue }),
      },
      include: { widgets: { orderBy: { position: 'asc' } } },
    });
  }

  public async remove(workspaceId: string, projectId: string, dashboardId: string) {
    await this.get(workspaceId, projectId, dashboardId);
    await this.database.dashboard.delete({ where: { id: dashboardId } });
    return { id: dashboardId, deleted: true };
  }

  public async addWidget(
    workspaceId: string,
    projectId: string,
    dashboardId: string,
    input: CreateWidgetDto,
  ) {
    const dashboard = await this.get(workspaceId, projectId, dashboardId);
    await this.requireVersion(workspaceId, projectId, input.datasetId, input.datasetVersionId);
    const configuration = configurationSchema.parse(input.configuration);
    return this.database.dashboardWidget.create({
      data: {
        dashboardId,
        workspaceId,
        projectId,
        datasetId: input.datasetId,
        datasetVersionId: input.datasetVersionId,
        type: input.type,
        title: input.title.trim(),
        configuration: configuration as Prisma.InputJsonValue,
        position: dashboard.widgets.length,
      },
    });
  }

  public async updateWidget(
    workspaceId: string,
    projectId: string,
    dashboardId: string,
    widgetId: string,
    input: UpdateWidgetDto,
  ) {
    await this.requireWidget(workspaceId, projectId, dashboardId, widgetId);
    const configuration = input.configuration
      ? configurationSchema.parse(input.configuration)
      : undefined;
    return this.database.dashboardWidget.update({
      where: { id: widgetId },
      data: {
        ...(input.type === undefined ? {} : { type: input.type }),
        ...(input.title === undefined ? {} : { title: input.title.trim() }),
        ...(input.position === undefined ? {} : { position: input.position }),
        ...(input.x === undefined ? {} : { x: input.x }),
        ...(input.y === undefined ? {} : { y: input.y }),
        ...(input.width === undefined ? {} : { width: input.width }),
        ...(input.height === undefined ? {} : { height: input.height }),
        ...(configuration ? { configuration: configuration as Prisma.InputJsonValue } : {}),
      },
    });
  }

  public async removeWidget(
    workspaceId: string,
    projectId: string,
    dashboardId: string,
    widgetId: string,
  ) {
    await this.requireWidget(workspaceId, projectId, dashboardId, widgetId);
    await this.database.dashboardWidget.delete({ where: { id: widgetId } });
    return { id: widgetId, deleted: true };
  }

  public async saveLayout(
    workspaceId: string,
    projectId: string,
    dashboardId: string,
    input: DashboardLayoutDto,
  ) {
    const dashboard = await this.get(workspaceId, projectId, dashboardId);
    const ids = new Set(dashboard.widgets.map((widget) => widget.id));
    const layout = z
      .array(
        z
          .object({
            id: z.string().uuid(),
            position: z.number().int().min(0),
            x: z.number().int().min(0).max(11),
            y: z.number().int().min(0),
            width: z.number().int().min(1).max(12),
            height: z.number().int().min(2).max(12),
          })
          .strict(),
      )
      .max(100)
      .parse(input.widgets);
    if (layout.length !== ids.size || layout.some((item) => !ids.has(item.id))) {
      throw new ApiHttpException(
        HttpStatus.UNPROCESSABLE_ENTITY,
        'INVALID_DASHBOARD_LAYOUT',
        'Layout must contain every dashboard widget exactly once.',
      );
    }
    await this.database.$transaction(
      layout.map((item) =>
        this.database.dashboardWidget.update({ where: { id: item.id }, data: item }),
      ),
    );
    return this.get(workspaceId, projectId, dashboardId);
  }

  public async render(
    workspaceId: string,
    projectId: string,
    dashboardId: string,
    widgetId: string,
    userId: string,
    runtimeFilters: unknown[],
  ) {
    const dashboard = await this.get(workspaceId, projectId, dashboardId);
    const widget = await this.requireWidget(workspaceId, projectId, dashboardId, widgetId);
    const configuration = configurationSchema.parse(widget.configuration);
    const filters = [
      ...z.array(filterSchema).max(20).parse(dashboard.filters),
      ...z.array(filterSchema).max(20).parse(runtimeFilters),
      ...configuration.filters,
    ];
    const aggregations = configuration.metrics.map((metric, index) => ({
      function: metric.aggregation,
      ...(metric.column ? { column: metric.column } : {}),
      alias: metric.label || `metric_${index + 1}`,
    }));
    const grouped = ['LINE', 'BAR', 'AREA', 'PIE', 'DONUT', 'HEATMAP'].includes(widget.type);
    const select = ['TABLE', 'SCATTER', 'HISTOGRAM'].includes(widget.type)
      ? [
          ...configuration.dimensions,
          ...configuration.metrics.flatMap((metric) => (metric.column ? [metric.column] : [])),
        ]
      : [];
    const result = await this.datasets.executeQuery(
      workspaceId,
      projectId,
      widget.datasetId,
      userId,
      'VISUAL',
      widget.datasetVersionId,
      {
        mode: 'VISUAL',
        visual: {
          select: [...new Set(select)],
          filters,
          sorts: configuration.sorting,
          group_by: grouped ? configuration.dimensions : [],
          aggregations: ['TABLE', 'SCATTER', 'HISTOGRAM'].includes(widget.type) ? [] : aggregations,
          limit: configuration.limit,
        },
      },
    );
    return { widgetId, type: widget.type, title: widget.title, configuration, result };
  }

  private async requireWidget(
    workspaceId: string,
    projectId: string,
    dashboardId: string,
    widgetId: string,
  ) {
    const widget = await this.database.dashboardWidget.findFirst({
      where: { id: widgetId, dashboardId, workspaceId, projectId },
    });
    if (!widget)
      throw new ApiHttpException(
        HttpStatus.NOT_FOUND,
        'DASHBOARD_WIDGET_NOT_FOUND',
        'Dashboard widget not found.',
      );
    return widget;
  }

  private async requireVersion(
    workspaceId: string,
    projectId: string,
    datasetId: string,
    versionId: string,
  ) {
    const version = await this.database.datasetVersion.findFirst({
      where: { id: versionId, datasetId, dataset: { workspaceId, projectId } },
      select: { id: true },
    });
    if (!version)
      throw new ApiHttpException(
        HttpStatus.NOT_FOUND,
        'DATASET_VERSION_NOT_FOUND',
        'Dataset version not found.',
      );
  }

  private async requireProject(workspaceId: string, projectId: string) {
    const project = await this.database.project.findFirst({
      where: { id: projectId, workspaceId },
      select: { id: true },
    });
    if (!project)
      throw new ApiHttpException(HttpStatus.NOT_FOUND, 'PROJECT_NOT_FOUND', 'Project not found.');
  }
}
