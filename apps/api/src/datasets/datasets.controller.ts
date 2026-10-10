import {
  Body,
  Controller,
  Get,
  Inject,
  Param,
  ParseUUIDPipe,
  Post,
  Req,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiBearerAuth, ApiBody, ApiConsumes, ApiTags } from '@nestjs/swagger';
import type { ApiResponse } from '@hidata/types';

import type { AuthenticatedRequest, AuthenticatedUser } from '../auth/auth.types';
import { CurrentUser } from '../auth/current-user.decorator';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { getRequestMetadata } from '../auth/request-metadata';
import type { RequestWithId } from '../common/request-id';
import { WorkspaceAccessGuard } from '../workspaces/workspace-access.guard';
import { WorkspaceRoles } from '../workspaces/workspace-roles.decorator';
import {
  BranchVersionDto,
  CleaningPlanDto,
  GenerateInsightsDto,
  SqlQueryDto,
  StatisticsDto,
  UploadDatasetDto,
  VisualQueryDto,
} from './dataset.dto';
import { DatasetsService } from './datasets.service';

@ApiTags('datasets')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, WorkspaceAccessGuard)
@WorkspaceRoles('OWNER', 'ADMIN', 'ANALYST', 'VIEWER')
@Controller('workspaces/:workspaceId/projects/:projectId/datasets')
export class DatasetsController {
  public constructor(@Inject(DatasetsService) private readonly datasets: DatasetsService) {}

  @Get()
  public async list(
    @Param('workspaceId', ParseUUIDPipe) workspaceId: string,
    @Param('projectId', ParseUUIDPipe) projectId: string,
  ): Promise<ApiResponse<unknown[]>> {
    return { data: await this.datasets.list(workspaceId, projectId) };
  }

  @Post()
  @WorkspaceRoles('OWNER', 'ADMIN', 'ANALYST')
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      required: ['file'],
      properties: {
        file: { type: 'string', format: 'binary' },
        name: { type: 'string', maxLength: 160 },
      },
    },
  })
  @UseInterceptors(FileInterceptor('file'))
  public async upload(
    @Param('workspaceId', ParseUUIDPipe) workspaceId: string,
    @Param('projectId', ParseUUIDPipe) projectId: string,
    @UploadedFile() file: Express.Multer.File | undefined,
    @Body() input: UploadDatasetDto,
    @CurrentUser() user: AuthenticatedUser,
    @Req() request: AuthenticatedRequest & RequestWithId,
  ): Promise<ApiResponse<unknown>> {
    return {
      data: await this.datasets.upload(
        workspaceId,
        projectId,
        user.id,
        file,
        input,
        getRequestMetadata(request),
      ),
    };
  }

  @Get(':datasetId')
  public async get(
    @Param('workspaceId', ParseUUIDPipe) workspaceId: string,
    @Param('projectId', ParseUUIDPipe) projectId: string,
    @Param('datasetId', ParseUUIDPipe) datasetId: string,
  ): Promise<ApiResponse<unknown>> {
    return { data: await this.datasets.get(workspaceId, projectId, datasetId) };
  }

  @Post(':datasetId/cleaning/preview')
  @WorkspaceRoles('OWNER', 'ADMIN', 'ANALYST')
  public async previewCleaning(
    @Param('workspaceId', ParseUUIDPipe) workspaceId: string,
    @Param('projectId', ParseUUIDPipe) projectId: string,
    @Param('datasetId', ParseUUIDPipe) datasetId: string,
    @Body() input: CleaningPlanDto,
  ): Promise<ApiResponse<unknown>> {
    return { data: await this.datasets.previewCleaning(workspaceId, projectId, datasetId, input) };
  }

  @Post(':datasetId/cleaning/apply')
  @WorkspaceRoles('OWNER', 'ADMIN', 'ANALYST')
  public async applyCleaning(
    @Param('workspaceId', ParseUUIDPipe) workspaceId: string,
    @Param('projectId', ParseUUIDPipe) projectId: string,
    @Param('datasetId', ParseUUIDPipe) datasetId: string,
    @Body() input: CleaningPlanDto,
    @CurrentUser() user: AuthenticatedUser,
    @Req() request: AuthenticatedRequest & RequestWithId,
  ): Promise<ApiResponse<unknown>> {
    return {
      data: await this.datasets.applyCleaning(
        workspaceId,
        projectId,
        datasetId,
        user.id,
        input,
        getRequestMetadata(request),
      ),
    };
  }

  @Post(':datasetId/versions/branch')
  @WorkspaceRoles('OWNER', 'ADMIN', 'ANALYST')
  public async branchVersion(
    @Param('workspaceId', ParseUUIDPipe) workspaceId: string,
    @Param('projectId', ParseUUIDPipe) projectId: string,
    @Param('datasetId', ParseUUIDPipe) datasetId: string,
    @Body() input: BranchVersionDto,
    @CurrentUser() user: AuthenticatedUser,
    @Req() request: AuthenticatedRequest & RequestWithId,
  ): Promise<ApiResponse<unknown>> {
    return {
      data: await this.datasets.applyCleaning(
        workspaceId,
        projectId,
        datasetId,
        user.id,
        { sourceVersionId: input.sourceVersionId, operations: [{ type: 'RESTORE_VERSION' }] },
        getRequestMetadata(request),
      ),
    };
  }

  @Post(':datasetId/query/visual')
  public async visualQuery(
    @Param('workspaceId', ParseUUIDPipe) workspaceId: string,
    @Param('projectId', ParseUUIDPipe) projectId: string,
    @Param('datasetId', ParseUUIDPipe) datasetId: string,
    @Body() input: VisualQueryDto,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<ApiResponse<unknown>> {
    return {
      data: await this.datasets.executeQuery(
        workspaceId,
        projectId,
        datasetId,
        user.id,
        'VISUAL',
        input.datasetVersionId,
        { mode: 'VISUAL', visual: input.visual },
      ),
    };
  }

  @Post(':datasetId/query/sql')
  @WorkspaceRoles('OWNER', 'ADMIN', 'ANALYST')
  public async sqlQuery(
    @Param('workspaceId', ParseUUIDPipe) workspaceId: string,
    @Param('projectId', ParseUUIDPipe) projectId: string,
    @Param('datasetId', ParseUUIDPipe) datasetId: string,
    @Body() input: SqlQueryDto,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<ApiResponse<unknown>> {
    return {
      data: await this.datasets.executeQuery(
        workspaceId,
        projectId,
        datasetId,
        user.id,
        'SQL',
        input.datasetVersionId,
        { mode: 'SQL', sql: input.sql, row_limit: input.rowLimit ?? 100 },
      ),
    };
  }

  @Get(':datasetId/query/history')
  public async queryHistory(
    @Param('workspaceId', ParseUUIDPipe) workspaceId: string,
    @Param('projectId', ParseUUIDPipe) projectId: string,
    @Param('datasetId', ParseUUIDPipe) datasetId: string,
  ): Promise<ApiResponse<unknown>> {
    return { data: await this.datasets.queryHistory(workspaceId, projectId, datasetId) };
  }

  @Post(':datasetId/statistics')
  public async statistics(
    @Param('workspaceId', ParseUUIDPipe) workspaceId: string,
    @Param('projectId', ParseUUIDPipe) projectId: string,
    @Param('datasetId', ParseUUIDPipe) datasetId: string,
    @Body() input: StatisticsDto,
  ): Promise<ApiResponse<unknown>> {
    return { data: await this.datasets.statistics(workspaceId, projectId, datasetId, input) };
  }

  @Post(':datasetId/insights/generate')
  @WorkspaceRoles('OWNER', 'ADMIN', 'ANALYST')
  public async generateInsights(
    @Param('workspaceId', ParseUUIDPipe) workspaceId: string,
    @Param('projectId', ParseUUIDPipe) projectId: string,
    @Param('datasetId', ParseUUIDPipe) datasetId: string,
    @CurrentUser() user: AuthenticatedUser,
    @Body() input: GenerateInsightsDto,
  ): Promise<ApiResponse<unknown>> {
    return {
      data: await this.datasets.generateInsights(
        workspaceId,
        projectId,
        datasetId,
        user.id,
        input.datasetVersionId,
      ),
    };
  }

  @Get(':datasetId/insights')
  public async insights(
    @Param('workspaceId', ParseUUIDPipe) workspaceId: string,
    @Param('projectId', ParseUUIDPipe) projectId: string,
    @Param('datasetId', ParseUUIDPipe) datasetId: string,
  ): Promise<ApiResponse<unknown>> {
    return { data: await this.datasets.insights(workspaceId, projectId, datasetId) };
  }
}
