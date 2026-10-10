import {
  Body,
  Controller,
  Get,
  Inject,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import type { ApiResponse } from '@hidata/types';

import { CurrentUser } from '../auth/current-user.decorator';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { getRequestMetadata } from '../auth/request-metadata';
import type { AuthenticatedRequest, AuthenticatedUser } from '../auth/auth.types';
import type { RequestWithId } from '../common/request-id';
import { WorkspaceAccessGuard } from './workspace-access.guard';
import { CreateWorkspaceDto, UpdateWorkspaceDto } from './workspace.dto';
import { WorkspaceRoles } from './workspace-roles.decorator';
import { WorkspacesService } from './workspaces.service';

@ApiTags('workspaces')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('workspaces')
export class WorkspacesController {
  public constructor(@Inject(WorkspacesService) private readonly workspaces: WorkspacesService) {}

  @Get()
  public async list(@CurrentUser() user: AuthenticatedUser): Promise<ApiResponse<unknown[]>> {
    return { data: await this.workspaces.list(user.id) };
  }

  @Post()
  public async create(
    @Body() input: CreateWorkspaceDto,
    @CurrentUser() user: AuthenticatedUser,
    @Req() request: AuthenticatedRequest & RequestWithId,
  ): Promise<ApiResponse<unknown>> {
    return { data: await this.workspaces.create(user.id, input, getRequestMetadata(request)) };
  }

  @Get(':workspaceId')
  @UseGuards(WorkspaceAccessGuard)
  public async get(
    @Param('workspaceId', ParseUUIDPipe) workspaceId: string,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<ApiResponse<unknown>> {
    return { data: await this.workspaces.get(user.id, workspaceId) };
  }

  @Patch(':workspaceId/settings')
  @UseGuards(WorkspaceAccessGuard)
  @WorkspaceRoles('OWNER', 'ADMIN')
  public async updateSettings(
    @Param('workspaceId', ParseUUIDPipe) workspaceId: string,
    @Body() input: UpdateWorkspaceDto,
    @CurrentUser() user: AuthenticatedUser,
    @Req() request: AuthenticatedRequest & RequestWithId,
  ): Promise<ApiResponse<unknown>> {
    return {
      data: await this.workspaces.updateSettings(
        workspaceId,
        user.id,
        input.name,
        getRequestMetadata(request),
      ),
    };
  }
}
