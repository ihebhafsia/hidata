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
import { CollaborationService } from './collaboration.service';
import { AcceptInvitationDto, ChangeMemberRoleDto, InviteMemberDto } from './workspace.dto';
import { WorkspaceAccessGuard } from './workspace-access.guard';
import { WorkspaceRoles } from './workspace-roles.decorator';

@ApiTags('collaboration')
@ApiBearerAuth()
@Controller()
export class CollaborationController {
  public constructor(
    @Inject(CollaborationService) private readonly collaboration: CollaborationService,
  ) {}

  @Get('workspaces/:workspaceId/team')
  @UseGuards(JwtAuthGuard, WorkspaceAccessGuard)
  public async overview(
    @Param('workspaceId', ParseUUIDPipe) workspaceId: string,
    @Req() request: AuthenticatedRequest,
  ): Promise<ApiResponse<unknown>> {
    return {
      data: await this.collaboration.overview(workspaceId, request.workspaceMembership!.role),
    };
  }

  @Post('workspaces/:workspaceId/invitations')
  @UseGuards(JwtAuthGuard, WorkspaceAccessGuard)
  @WorkspaceRoles('OWNER', 'ADMIN')
  public async invite(
    @Param('workspaceId', ParseUUIDPipe) workspaceId: string,
    @Body() input: InviteMemberDto,
    @CurrentUser() user: AuthenticatedUser,
    @Req() request: AuthenticatedRequest & RequestWithId,
  ): Promise<ApiResponse<unknown>> {
    return {
      data: await this.collaboration.invite(
        workspaceId,
        user.id,
        request.workspaceMembership!.role,
        input.email,
        input.role,
        getRequestMetadata(request),
      ),
    };
  }

  @Post('invitations/accept')
  @UseGuards(JwtAuthGuard)
  public async accept(
    @Body() input: AcceptInvitationDto,
    @CurrentUser() user: AuthenticatedUser,
    @Req() request: AuthenticatedRequest & RequestWithId,
  ): Promise<ApiResponse<unknown>> {
    return {
      data: await this.collaboration.accept(
        input.token,
        user.id,
        user.email,
        getRequestMetadata(request),
      ),
    };
  }

  @Patch('workspaces/:workspaceId/members/:memberId')
  @UseGuards(JwtAuthGuard, WorkspaceAccessGuard)
  @WorkspaceRoles('OWNER', 'ADMIN')
  public async changeRole(
    @Param('workspaceId', ParseUUIDPipe) workspaceId: string,
    @Param('memberId', ParseUUIDPipe) memberId: string,
    @Body() input: ChangeMemberRoleDto,
    @CurrentUser() user: AuthenticatedUser,
    @Req() request: AuthenticatedRequest & RequestWithId,
  ): Promise<ApiResponse<unknown>> {
    return {
      data: await this.collaboration.changeRole(
        workspaceId,
        user.id,
        request.workspaceMembership!.role,
        memberId,
        input.role,
        getRequestMetadata(request),
      ),
    };
  }

  @Delete('workspaces/:workspaceId/members/:memberId')
  @UseGuards(JwtAuthGuard, WorkspaceAccessGuard)
  @WorkspaceRoles('OWNER', 'ADMIN')
  public async remove(
    @Param('workspaceId', ParseUUIDPipe) workspaceId: string,
    @Param('memberId', ParseUUIDPipe) memberId: string,
    @CurrentUser() user: AuthenticatedUser,
    @Req() request: AuthenticatedRequest & RequestWithId,
  ): Promise<ApiResponse<unknown>> {
    return {
      data: await this.collaboration.remove(
        workspaceId,
        user.id,
        request.workspaceMembership!.role,
        memberId,
        getRequestMetadata(request),
      ),
    };
  }
}
