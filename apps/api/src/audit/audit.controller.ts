import { Controller, Get, Inject, Param, ParseUUIDPipe, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import type { ApiResponse } from '@hidata/types';

import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { ProjectListQueryDto } from '../workspaces/workspace.dto';
import { WorkspaceAccessGuard } from '../workspaces/workspace-access.guard';
import { WorkspaceRoles } from '../workspaces/workspace-roles.decorator';
import { AuditService } from './audit.service';

@ApiTags('audit')
@ApiBearerAuth()
@Controller('workspaces/:workspaceId/audit-logs')
@UseGuards(JwtAuthGuard, WorkspaceAccessGuard)
@WorkspaceRoles('OWNER', 'ADMIN')
export class AuditController {
  public constructor(@Inject(AuditService) private readonly audit: AuditService) {}

  @Get()
  public async list(
    @Param('workspaceId', ParseUUIDPipe) workspaceId: string,
    @Query() query: ProjectListQueryDto,
  ): Promise<ApiResponse<unknown>> {
    return { data: await this.audit.list(workspaceId, query.cursor, query.limit) };
  }
}
