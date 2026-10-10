import { HttpStatus, Inject, Injectable } from '@nestjs/common';

import { AuditService } from '../audit/audit.service';
import type { RequestMetadata } from '../auth/auth.types';
import { ApiHttpException } from '../common/api-http-exception';
import { createSlug } from '../common/slug';
import { DatabaseService } from '../infrastructure/database.service';
import type { CreateWorkspaceDto } from './workspace.dto';

@Injectable()
export class WorkspacesService {
  public constructor(
    @Inject(DatabaseService) private readonly database: DatabaseService,
    @Inject(AuditService) private readonly audit: AuditService,
  ) {}

  public async list(userId: string) {
    const memberships = await this.database.workspaceMember.findMany({
      where: { userId },
      take: 100,
      orderBy: { createdAt: 'desc' },
      include: { workspace: true },
    });
    return memberships.map(({ workspace, role }) => ({
      id: workspace.id,
      name: workspace.name,
      slug: workspace.slug,
      role,
      createdAt: workspace.createdAt.toISOString(),
      updatedAt: workspace.updatedAt.toISOString(),
    }));
  }

  public async get(userId: string, workspaceId: string) {
    const membership = await this.database.workspaceMember.findUnique({
      where: { workspaceId_userId: { workspaceId, userId } },
      include: { workspace: true },
    });
    if (!membership) {
      throw new ApiHttpException(
        HttpStatus.NOT_FOUND,
        'WORKSPACE_NOT_FOUND',
        'Workspace not found.',
      );
    }
    return {
      id: membership.workspace.id,
      name: membership.workspace.name,
      slug: membership.workspace.slug,
      role: membership.role,
      createdAt: membership.workspace.createdAt.toISOString(),
      updatedAt: membership.workspace.updatedAt.toISOString(),
    };
  }

  public async create(userId: string, input: CreateWorkspaceDto, request: RequestMetadata) {
    const workspace = await this.database.workspace.create({
      data: {
        name: input.name,
        slug: createSlug(input.name),
        createdById: userId,
        members: { create: { userId, role: 'OWNER' } },
      },
    });
    await this.audit.record(
      {
        action: 'workspace.created',
        actorId: userId,
        workspaceId: workspace.id,
        targetType: 'Workspace',
        targetId: workspace.id,
      },
      request,
    );
    return {
      id: workspace.id,
      name: workspace.name,
      slug: workspace.slug,
      role: 'OWNER' as const,
      createdAt: workspace.createdAt.toISOString(),
      updatedAt: workspace.updatedAt.toISOString(),
    };
  }

  public async updateSettings(
    workspaceId: string,
    userId: string,
    name: string,
    request: RequestMetadata,
  ) {
    const workspace = await this.database.workspace.update({
      where: { id: workspaceId },
      data: { name },
    });
    await this.audit.record(
      {
        action: 'workspace.settings_changed',
        actorId: userId,
        workspaceId,
        targetType: 'Workspace',
        targetId: workspaceId,
        metadata: { fields: ['name'] },
      },
      request,
    );
    return {
      id: workspace.id,
      name: workspace.name,
      slug: workspace.slug,
      updatedAt: workspace.updatedAt.toISOString(),
    };
  }
}
