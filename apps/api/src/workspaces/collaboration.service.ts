import { createHash, randomBytes } from 'node:crypto';

import { HttpStatus, Inject, Injectable } from '@nestjs/common';

import { AuditService } from '../audit/audit.service';
import type { RequestMetadata, WorkspaceRole } from '../auth/auth.types';
import { ApiHttpException } from '../common/api-http-exception';
import { DatabaseService } from '../infrastructure/database.service';
import { RedisService } from '../infrastructure/redis.service';
import { PERMISSION_MATRIX, WORKSPACE_PERMISSIONS } from './permission-matrix';

@Injectable()
export class CollaborationService {
  public constructor(
    @Inject(DatabaseService) private readonly database: DatabaseService,
    @Inject(AuditService) private readonly audit: AuditService,
    @Inject(RedisService) private readonly redis: RedisService,
  ) {}

  public async overview(workspaceId: string, role: WorkspaceRole) {
    const cacheKey = `team:${workspaceId}:${role}`;
    const cached = await this.redis.getJson<unknown>(cacheKey).catch(() => null);
    if (cached) return cached;
    const [members, invitations] = await Promise.all([
      this.database.workspaceMember.findMany({
        where: { workspaceId },
        orderBy: [{ role: 'asc' }, { createdAt: 'asc' }],
        include: { user: { select: { id: true, name: true, email: true } } },
      }),
      this.database.workspaceInvitation.findMany({
        where: { workspaceId, acceptedAt: null, revokedAt: null, expiresAt: { gt: new Date() } },
        orderBy: { createdAt: 'desc' },
        select: { id: true, email: true, role: true, expiresAt: true, createdAt: true },
      }),
    ]);
    const result = {
      role,
      permissions: WORKSPACE_PERMISSIONS[role],
      permissionMatrix: PERMISSION_MATRIX,
      members: members.map((member) => ({
        id: member.id,
        role: member.role,
        joinedAt: member.createdAt.toISOString(),
        user: member.user,
      })),
      invitations: invitations.map((invitation) => ({
        ...invitation,
        expiresAt: invitation.expiresAt.toISOString(),
        createdAt: invitation.createdAt.toISOString(),
      })),
    };
    await this.redis.setJson(cacheKey, result, 15).catch(() => undefined);
    return result;
  }

  public async invite(
    workspaceId: string,
    actorId: string,
    actorRole: WorkspaceRole,
    emailInput: string,
    role: WorkspaceRole,
    request: RequestMetadata,
  ) {
    this.assertAssignable(actorRole, role);
    const email = emailInput.trim().toLowerCase();
    const existingUser = await this.database.user.findUnique({
      where: { email },
      select: { id: true },
    });
    if (existingUser) {
      const member = await this.database.workspaceMember.findUnique({
        where: { workspaceId_userId: { workspaceId, userId: existingUser.id } },
      });
      if (member)
        throw new ApiHttpException(
          HttpStatus.CONFLICT,
          'ALREADY_WORKSPACE_MEMBER',
          'This user is already a workspace member.',
        );
    }
    await this.database.workspaceInvitation.updateMany({
      where: { workspaceId, email, acceptedAt: null, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    const token = randomBytes(32).toString('base64url');
    const invitation = await this.database.workspaceInvitation.create({
      data: {
        workspaceId,
        invitedById: actorId,
        email,
        role,
        tokenHash: this.hash(token),
        expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1_000),
      },
    });
    await this.invalidate(workspaceId);
    await this.audit.record(
      {
        action: 'member.invited',
        actorId,
        workspaceId,
        targetType: 'WorkspaceInvitation',
        targetId: invitation.id,
        metadata: { email, role },
      },
      request,
    );
    return { id: invitation.id, email, role, token, expiresAt: invitation.expiresAt.toISOString() };
  }

  public async accept(token: string, userId: string, userEmail: string, request: RequestMetadata) {
    const invitation = await this.database.workspaceInvitation.findUnique({
      where: { tokenHash: this.hash(token) },
      include: { workspace: { select: { id: true, name: true, slug: true } } },
    });
    if (
      !invitation ||
      invitation.acceptedAt ||
      invitation.revokedAt ||
      invitation.expiresAt <= new Date()
    )
      throw new ApiHttpException(
        HttpStatus.BAD_REQUEST,
        'INVITATION_INVALID',
        'The invitation is invalid or expired.',
      );
    if (invitation.email !== userEmail.toLowerCase())
      throw new ApiHttpException(
        HttpStatus.FORBIDDEN,
        'INVITATION_EMAIL_MISMATCH',
        'This invitation belongs to another account.',
      );
    await this.database.$transaction([
      this.database.workspaceMember.upsert({
        where: { workspaceId_userId: { workspaceId: invitation.workspaceId, userId } },
        create: { workspaceId: invitation.workspaceId, userId, role: invitation.role },
        update: {},
      }),
      this.database.workspaceInvitation.update({
        where: { id: invitation.id },
        data: { acceptedAt: new Date() },
      }),
    ]);
    await this.invalidate(invitation.workspaceId);
    await this.audit.record(
      {
        action: 'member.invitation_accepted',
        actorId: userId,
        workspaceId: invitation.workspaceId,
        targetType: 'WorkspaceMember',
        targetId: userId,
        metadata: { role: invitation.role },
      },
      request,
    );
    return { ...invitation.workspace, role: invitation.role };
  }

  public async changeRole(
    workspaceId: string,
    actorId: string,
    actorRole: WorkspaceRole,
    memberId: string,
    role: WorkspaceRole,
    request: RequestMetadata,
  ) {
    this.assertAssignable(actorRole, role);
    const member = await this.member(workspaceId, memberId);
    this.assertManageable(actorId, actorRole, member.userId, member.role);
    if (member.role === 'OWNER' && role !== 'OWNER')
      await this.assertAnotherOwner(workspaceId, member.id);
    const updated = await this.database.workspaceMember.update({
      where: { id: member.id },
      data: { role },
    });
    await this.invalidate(workspaceId);
    await this.audit.record(
      {
        action: 'member.role_changed',
        actorId,
        workspaceId,
        targetType: 'WorkspaceMember',
        targetId: member.id,
        metadata: { from: member.role, to: role },
      },
      request,
    );
    return updated;
  }

  public async remove(
    workspaceId: string,
    actorId: string,
    actorRole: WorkspaceRole,
    memberId: string,
    request: RequestMetadata,
  ) {
    const member = await this.member(workspaceId, memberId);
    this.assertManageable(actorId, actorRole, member.userId, member.role);
    if (member.role === 'OWNER') await this.assertAnotherOwner(workspaceId, member.id);
    await this.database.workspaceMember.delete({ where: { id: member.id } });
    await this.invalidate(workspaceId);
    await this.audit.record(
      {
        action: 'member.removed',
        actorId,
        workspaceId,
        targetType: 'WorkspaceMember',
        targetId: member.id,
        metadata: { userId: member.userId, role: member.role },
      },
      request,
    );
    return { removed: true as const };
  }

  private async member(workspaceId: string, id: string) {
    const member = await this.database.workspaceMember.findFirst({ where: { id, workspaceId } });
    if (!member)
      throw new ApiHttpException(
        HttpStatus.NOT_FOUND,
        'MEMBER_NOT_FOUND',
        'Workspace member not found.',
      );
    return member;
  }

  private assertAssignable(actorRole: WorkspaceRole, role: WorkspaceRole) {
    if (role === 'OWNER' && actorRole !== 'OWNER')
      throw new ApiHttpException(
        HttpStatus.FORBIDDEN,
        'OWNER_ROLE_REQUIRED',
        'Only an owner can assign the owner role.',
      );
  }

  private assertManageable(
    actorId: string,
    actorRole: WorkspaceRole,
    targetUserId: string,
    targetRole: WorkspaceRole,
  ) {
    if (actorId === targetUserId)
      throw new ApiHttpException(
        HttpStatus.CONFLICT,
        'SELF_MEMBERSHIP_CHANGE_FORBIDDEN',
        'Use another owner to change your membership.',
      );
    if (actorRole !== 'OWNER' && ['OWNER', 'ADMIN'].includes(targetRole))
      throw new ApiHttpException(
        HttpStatus.FORBIDDEN,
        'MEMBER_MANAGEMENT_FORBIDDEN',
        'An admin cannot manage owners or other admins.',
      );
  }

  private async assertAnotherOwner(workspaceId: string, excludedId: string) {
    const count = await this.database.workspaceMember.count({
      where: { workspaceId, role: 'OWNER', id: { not: excludedId } },
    });
    if (count === 0)
      throw new ApiHttpException(
        HttpStatus.CONFLICT,
        'LAST_OWNER_REQUIRED',
        'A workspace must retain at least one owner.',
      );
  }

  private hash(token: string) {
    return createHash('sha256').update(token).digest('hex');
  }

  private async invalidate(workspaceId: string): Promise<void> {
    await Promise.all(
      (['OWNER', 'ADMIN', 'ANALYST', 'VIEWER'] as const).map((role) =>
        this.redis.delete(`team:${workspaceId}:${role}`).catch(() => undefined),
      ),
    );
  }
}
