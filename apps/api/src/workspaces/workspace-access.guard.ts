import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { CanActivate, ExecutionContext } from '@nestjs/common';

import { AuditService } from '../audit/audit.service';
import { getRequestMetadata } from '../auth/request-metadata';
import type { AuthenticatedRequest, WorkspaceRole } from '../auth/auth.types';
import { ApiHttpException } from '../common/api-http-exception';
import type { RequestWithId } from '../common/request-id';
import { DatabaseService } from '../infrastructure/database.service';
import { WORKSPACE_ROLES_KEY } from './workspace-roles.decorator';

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

@Injectable()
export class WorkspaceAccessGuard implements CanActivate {
  public constructor(
    @Inject(Reflector) private readonly reflector: Reflector,
    @Inject(DatabaseService) private readonly database: DatabaseService,
    @Inject(AuditService) private readonly audit: AuditService,
  ) {}

  public async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<AuthenticatedRequest & RequestWithId>();
    const rawWorkspaceId = request.params.workspaceId;
    const workspaceId = Array.isArray(rawWorkspaceId) ? rawWorkspaceId[0] : rawWorkspaceId;
    const membership =
      workspaceId && UUID_PATTERN.test(workspaceId)
        ? await this.database.workspaceMember.findUnique({
            where: { workspaceId_userId: { workspaceId, userId: request.user.id } },
            select: { id: true, workspaceId: true, role: true },
          })
        : null;

    if (!membership) {
      await this.audit.record(
        {
          action: 'access.denied',
          actorId: request.user.id,
          targetType: 'Workspace',
          targetId: workspaceId ?? null,
          metadata: { reason: 'not_a_member' },
        },
        getRequestMetadata(request),
      );
      throw new ApiHttpException(
        HttpStatus.NOT_FOUND,
        'WORKSPACE_NOT_FOUND',
        'Workspace not found.',
      );
    }

    const allowedRoles = this.reflector.getAllAndOverride<WorkspaceRole[]>(WORKSPACE_ROLES_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (allowedRoles && !allowedRoles.includes(membership.role)) {
      await this.audit.record(
        {
          action: 'access.denied',
          actorId: request.user.id,
          workspaceId: membership.workspaceId,
          targetType: 'Workspace',
          targetId: membership.workspaceId,
          metadata: {
            reason: 'insufficient_role',
            requiredRoles: allowedRoles,
            role: membership.role,
          },
        },
        getRequestMetadata(request),
      );
      throw new ApiHttpException(
        HttpStatus.FORBIDDEN,
        'INSUFFICIENT_WORKSPACE_ROLE',
        'Your workspace role does not permit this action.',
      );
    }

    request.workspaceMembership = membership;
    return true;
  }
}
