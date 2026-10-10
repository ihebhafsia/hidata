import {
  Body,
  Controller,
  Get,
  Inject,
  Param,
  ParseUUIDPipe,
  Post,
  Res,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import type { ApiResponse } from '@hidata/types';
import type { Response } from 'express';

import type { AuthenticatedUser } from '../auth/auth.types';
import { CurrentUser } from '../auth/current-user.decorator';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { WorkspaceAccessGuard } from '../workspaces/workspace-access.guard';
import { WorkspaceRoles } from '../workspaces/workspace-roles.decorator';
import { CreateReportDto } from './report.dto';
import { ReportsService } from './reports.service';

@ApiTags('reports')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, WorkspaceAccessGuard)
@WorkspaceRoles('OWNER', 'ADMIN', 'ANALYST', 'VIEWER')
@Controller('workspaces/:workspaceId/projects/:projectId/reports')
export class ReportsController {
  public constructor(@Inject(ReportsService) private readonly reports: ReportsService) {}

  @Post()
  @WorkspaceRoles('OWNER', 'ADMIN', 'ANALYST')
  public async create(
    @Param('workspaceId', ParseUUIDPipe) workspaceId: string,
    @Param('projectId', ParseUUIDPipe) projectId: string,
    @CurrentUser() user: AuthenticatedUser,
    @Body() input: CreateReportDto,
  ): Promise<ApiResponse<unknown>> {
    return { data: await this.reports.create(workspaceId, projectId, user.id, input) };
  }

  @Get()
  public async list(
    @Param('workspaceId', ParseUUIDPipe) workspaceId: string,
    @Param('projectId', ParseUUIDPipe) projectId: string,
  ): Promise<ApiResponse<unknown>> {
    return { data: await this.reports.list(workspaceId, projectId) };
  }

  @Get(':reportId')
  public async get(
    @Param('workspaceId', ParseUUIDPipe) workspaceId: string,
    @Param('projectId', ParseUUIDPipe) projectId: string,
    @Param('reportId', ParseUUIDPipe) reportId: string,
  ): Promise<ApiResponse<unknown>> {
    return { data: await this.reports.get(workspaceId, projectId, reportId) };
  }

  @Post(':reportId/retry')
  @WorkspaceRoles('OWNER', 'ADMIN', 'ANALYST')
  public async retry(
    @Param('workspaceId', ParseUUIDPipe) workspaceId: string,
    @Param('projectId', ParseUUIDPipe) projectId: string,
    @Param('reportId', ParseUUIDPipe) reportId: string,
  ): Promise<ApiResponse<unknown>> {
    return { data: await this.reports.retry(workspaceId, projectId, reportId) };
  }

  @Post(':reportId/cancel')
  @WorkspaceRoles('OWNER', 'ADMIN', 'ANALYST')
  public async cancel(
    @Param('workspaceId', ParseUUIDPipe) workspaceId: string,
    @Param('projectId', ParseUUIDPipe) projectId: string,
    @Param('reportId', ParseUUIDPipe) reportId: string,
  ): Promise<ApiResponse<unknown>> {
    return { data: await this.reports.cancel(workspaceId, projectId, reportId) };
  }

  @Get(':reportId/artifacts/:artifactId/download')
  public async download(
    @Param('workspaceId', ParseUUIDPipe) workspaceId: string,
    @Param('projectId', ParseUUIDPipe) projectId: string,
    @Param('reportId', ParseUUIDPipe) reportId: string,
    @Param('artifactId', ParseUUIDPipe) artifactId: string,
    @Res() response: Response,
  ): Promise<void> {
    const { artifact, body } = await this.reports.download(
      workspaceId,
      projectId,
      reportId,
      artifactId,
    );
    response.setHeader('Content-Type', artifact.mimeType);
    response.setHeader(
      'Content-Disposition',
      `attachment; filename="${artifact.filename.replaceAll('"', '')}"`,
    );
    response.setHeader('X-Content-Type-Options', 'nosniff');
    response.send(body);
  }
}
