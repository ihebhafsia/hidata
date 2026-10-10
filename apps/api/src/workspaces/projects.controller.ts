import {
  Body,
  Controller,
  Get,
  Inject,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import type { ApiResponse } from '@hidata/types';

import type { AuthenticatedRequest, AuthenticatedUser } from '../auth/auth.types';
import { CurrentUser } from '../auth/current-user.decorator';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { getRequestMetadata } from '../auth/request-metadata';
import type { RequestWithId } from '../common/request-id';
import { ProjectsService } from './projects.service';
import { WorkspaceAccessGuard } from './workspace-access.guard';
import { WorkspaceRoles } from './workspace-roles.decorator';
import { CreateProjectDto, ProjectListQueryDto } from './workspace.dto';

@ApiTags('projects')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, WorkspaceAccessGuard)
@WorkspaceRoles('OWNER', 'ADMIN', 'ANALYST', 'VIEWER')
@Controller('workspaces/:workspaceId/projects')
export class ProjectsController {
  public constructor(@Inject(ProjectsService) private readonly projects: ProjectsService) {}

  @Get()
  public async list(
    @Param('workspaceId', ParseUUIDPipe) workspaceId: string,
    @Query() query: ProjectListQueryDto,
  ): Promise<ApiResponse<unknown[]>> {
    const result = await this.projects.list(workspaceId, query);
    return { data: result.items, meta: result.meta };
  }

  @Post()
  @WorkspaceRoles('OWNER', 'ADMIN', 'ANALYST')
  public async create(
    @Param('workspaceId', ParseUUIDPipe) workspaceId: string,
    @Body() input: CreateProjectDto,
    @CurrentUser() user: AuthenticatedUser,
    @Req() request: AuthenticatedRequest & RequestWithId,
  ): Promise<ApiResponse<unknown>> {
    return {
      data: await this.projects.create(workspaceId, user.id, input, getRequestMetadata(request)),
    };
  }

  @Get(':projectId')
  public async get(
    @Param('workspaceId', ParseUUIDPipe) workspaceId: string,
    @Param('projectId', ParseUUIDPipe) projectId: string,
  ): Promise<ApiResponse<unknown>> {
    return { data: await this.projects.get(workspaceId, projectId) };
  }
}
