import {
  Body,
  Controller,
  Get,
  Inject,
  Param,
  ParseUUIDPipe,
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
import { AiAnalystService } from './ai-analyst.service';
import { AddAiChartDto, AskAiDto } from './ai.dto';

@ApiTags('ai-analyst')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, WorkspaceAccessGuard)
@WorkspaceRoles('OWNER', 'ADMIN', 'ANALYST', 'VIEWER')
@Controller('workspaces/:workspaceId/projects/:projectId/datasets/:datasetId/ai')
export class AiController {
  public constructor(@Inject(AiAnalystService) private readonly analyst: AiAnalystService) {}

  @Post('ask')
  public async ask(
    @Param('workspaceId', ParseUUIDPipe) workspaceId: string,
    @Param('projectId', ParseUUIDPipe) projectId: string,
    @Param('datasetId', ParseUUIDPipe) datasetId: string,
    @CurrentUser() user: AuthenticatedUser,
    @Body() input: AskAiDto,
  ): Promise<ApiResponse<unknown>> {
    return { data: await this.analyst.ask(workspaceId, projectId, datasetId, user.id, input) };
  }

  @Get('conversations')
  public async conversations(
    @Param('workspaceId', ParseUUIDPipe) workspaceId: string,
    @Param('projectId', ParseUUIDPipe) projectId: string,
    @Param('datasetId', ParseUUIDPipe) datasetId: string,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<ApiResponse<unknown>> {
    return { data: await this.analyst.conversations(workspaceId, projectId, datasetId, user.id) };
  }

  @Post('messages/:messageId/add-to-dashboard')
  @WorkspaceRoles('OWNER', 'ADMIN', 'ANALYST')
  public async addChart(
    @Param('workspaceId', ParseUUIDPipe) workspaceId: string,
    @Param('projectId', ParseUUIDPipe) projectId: string,
    @Param('datasetId', ParseUUIDPipe) datasetId: string,
    @Param('messageId', ParseUUIDPipe) messageId: string,
    @CurrentUser() user: AuthenticatedUser,
    @Body() input: AddAiChartDto,
  ): Promise<ApiResponse<unknown>> {
    return {
      data: await this.analyst.addChart(
        workspaceId,
        projectId,
        datasetId,
        user.id,
        messageId,
        input.dashboardId,
      ),
    };
  }
}
