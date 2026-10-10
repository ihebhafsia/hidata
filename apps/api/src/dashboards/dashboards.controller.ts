import {
  Body,
  Controller,
  Delete,
  Get,
  Inject,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import type { ApiResponse } from '@hidata/types';

import type { AuthenticatedUser } from '../auth/auth.types';
import { CurrentUser } from '../auth/current-user.decorator';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { WorkspaceAccessGuard } from '../workspaces/workspace-access.guard';
import { WorkspaceRoles } from '../workspaces/workspace-roles.decorator';
import {
  CreateDashboardDto,
  CreateWidgetDto,
  DashboardLayoutDto,
  UpdateDashboardDto,
  UpdateWidgetDto,
} from './dashboard.dto';
import { DashboardsService } from './dashboards.service';

@ApiTags('dashboards')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, WorkspaceAccessGuard)
@WorkspaceRoles('OWNER', 'ADMIN', 'ANALYST', 'VIEWER')
@Controller('workspaces/:workspaceId/projects/:projectId/dashboards')
export class DashboardsController {
  public constructor(@Inject(DashboardsService) private readonly dashboards: DashboardsService) {}

  @Get()
  public async list(
    @Param('workspaceId', ParseUUIDPipe) workspaceId: string,
    @Param('projectId', ParseUUIDPipe) projectId: string,
  ): Promise<ApiResponse<unknown>> {
    return { data: await this.dashboards.list(workspaceId, projectId) };
  }

  @Post()
  @WorkspaceRoles('OWNER', 'ADMIN', 'ANALYST')
  public async create(
    @Param('workspaceId', ParseUUIDPipe) workspaceId: string,
    @Param('projectId', ParseUUIDPipe) projectId: string,
    @CurrentUser() user: AuthenticatedUser,
    @Body() input: CreateDashboardDto,
  ): Promise<ApiResponse<unknown>> {
    return { data: await this.dashboards.create(workspaceId, projectId, user.id, input) };
  }

  @Get(':dashboardId')
  public async get(
    @Param('workspaceId', ParseUUIDPipe) workspaceId: string,
    @Param('projectId', ParseUUIDPipe) projectId: string,
    @Param('dashboardId', ParseUUIDPipe) dashboardId: string,
  ): Promise<ApiResponse<unknown>> {
    return { data: await this.dashboards.get(workspaceId, projectId, dashboardId) };
  }

  @Patch(':dashboardId')
  @WorkspaceRoles('OWNER', 'ADMIN', 'ANALYST')
  public async update(
    @Param('workspaceId', ParseUUIDPipe) workspaceId: string,
    @Param('projectId', ParseUUIDPipe) projectId: string,
    @Param('dashboardId', ParseUUIDPipe) dashboardId: string,
    @Body() input: UpdateDashboardDto,
  ): Promise<ApiResponse<unknown>> {
    return { data: await this.dashboards.update(workspaceId, projectId, dashboardId, input) };
  }

  @Delete(':dashboardId')
  @WorkspaceRoles('OWNER', 'ADMIN')
  public async remove(
    @Param('workspaceId', ParseUUIDPipe) workspaceId: string,
    @Param('projectId', ParseUUIDPipe) projectId: string,
    @Param('dashboardId', ParseUUIDPipe) dashboardId: string,
  ): Promise<ApiResponse<unknown>> {
    return { data: await this.dashboards.remove(workspaceId, projectId, dashboardId) };
  }

  @Post(':dashboardId/widgets')
  @WorkspaceRoles('OWNER', 'ADMIN', 'ANALYST')
  public async addWidget(
    @Param('workspaceId', ParseUUIDPipe) workspaceId: string,
    @Param('projectId', ParseUUIDPipe) projectId: string,
    @Param('dashboardId', ParseUUIDPipe) dashboardId: string,
    @Body() input: CreateWidgetDto,
  ): Promise<ApiResponse<unknown>> {
    return { data: await this.dashboards.addWidget(workspaceId, projectId, dashboardId, input) };
  }

  @Patch(':dashboardId/widgets/:widgetId')
  @WorkspaceRoles('OWNER', 'ADMIN', 'ANALYST')
  public async updateWidget(
    @Param('workspaceId', ParseUUIDPipe) workspaceId: string,
    @Param('projectId', ParseUUIDPipe) projectId: string,
    @Param('dashboardId', ParseUUIDPipe) dashboardId: string,
    @Param('widgetId', ParseUUIDPipe) widgetId: string,
    @Body() input: UpdateWidgetDto,
  ): Promise<ApiResponse<unknown>> {
    return {
      data: await this.dashboards.updateWidget(
        workspaceId,
        projectId,
        dashboardId,
        widgetId,
        input,
      ),
    };
  }

  @Delete(':dashboardId/widgets/:widgetId')
  @WorkspaceRoles('OWNER', 'ADMIN', 'ANALYST')
  public async removeWidget(
    @Param('workspaceId', ParseUUIDPipe) workspaceId: string,
    @Param('projectId', ParseUUIDPipe) projectId: string,
    @Param('dashboardId', ParseUUIDPipe) dashboardId: string,
    @Param('widgetId', ParseUUIDPipe) widgetId: string,
  ): Promise<ApiResponse<unknown>> {
    return {
      data: await this.dashboards.removeWidget(workspaceId, projectId, dashboardId, widgetId),
    };
  }

  @Patch(':dashboardId/layout')
  @WorkspaceRoles('OWNER', 'ADMIN', 'ANALYST')
  public async saveLayout(
    @Param('workspaceId', ParseUUIDPipe) workspaceId: string,
    @Param('projectId', ParseUUIDPipe) projectId: string,
    @Param('dashboardId', ParseUUIDPipe) dashboardId: string,
    @Body() input: DashboardLayoutDto,
  ): Promise<ApiResponse<unknown>> {
    return { data: await this.dashboards.saveLayout(workspaceId, projectId, dashboardId, input) };
  }

  @Post(':dashboardId/widgets/:widgetId/render')
  public async render(
    @Param('workspaceId', ParseUUIDPipe) workspaceId: string,
    @Param('projectId', ParseUUIDPipe) projectId: string,
    @Param('dashboardId', ParseUUIDPipe) dashboardId: string,
    @Param('widgetId', ParseUUIDPipe) widgetId: string,
    @CurrentUser() user: AuthenticatedUser,
    @Body('filters') filters: unknown[] = [],
  ): Promise<ApiResponse<unknown>> {
    return {
      data: await this.dashboards.render(
        workspaceId,
        projectId,
        dashboardId,
        widgetId,
        user.id,
        filters,
      ),
    };
  }
}
