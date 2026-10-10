import { HttpStatus, Inject, Injectable } from '@nestjs/common';

import { AuditService } from '../audit/audit.service';
import type { RequestMetadata } from '../auth/auth.types';
import { ApiHttpException } from '../common/api-http-exception';
import { createSlug } from '../common/slug';
import { DatabaseService } from '../infrastructure/database.service';
import type { CreateProjectDto, ProjectListQueryDto } from './workspace.dto';

@Injectable()
export class ProjectsService {
  public constructor(
    @Inject(DatabaseService) private readonly database: DatabaseService,
    @Inject(AuditService) private readonly audit: AuditService,
  ) {}

  public async list(workspaceId: string, query: ProjectListQueryDto) {
    const limit = query.limit ?? 50;
    const projects = await this.database.project.findMany({
      where: { workspaceId },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: limit + 1,
      ...(query.cursor ? { cursor: { id: query.cursor }, skip: 1 } : {}),
    });
    const hasNextPage = projects.length > limit;
    const items = projects.slice(0, limit).map((project) => this.serialize(project));
    return {
      items,
      meta: {
        nextCursor: hasNextPage ? (items.at(-1)?.id ?? null) : null,
        hasNextPage,
        limit,
      },
    };
  }

  public async get(workspaceId: string, projectId: string) {
    const project = await this.database.project.findFirst({
      where: { id: projectId, workspaceId },
    });
    if (!project) {
      throw new ApiHttpException(HttpStatus.NOT_FOUND, 'PROJECT_NOT_FOUND', 'Project not found.');
    }
    return this.serialize(project);
  }

  public async create(
    workspaceId: string,
    userId: string,
    input: CreateProjectDto,
    request: RequestMetadata,
  ) {
    const project = await this.database.project.create({
      data: {
        workspaceId,
        createdById: userId,
        name: input.name,
        slug: createSlug(input.name, 'project'),
        description: input.description || null,
      },
    });
    await this.audit.record(
      {
        action: 'project.created',
        actorId: userId,
        workspaceId,
        targetType: 'Project',
        targetId: project.id,
      },
      request,
    );
    return this.serialize(project);
  }

  private serialize(project: {
    id: string;
    workspaceId: string;
    createdById: string | null;
    name: string;
    slug: string;
    description: string | null;
    createdAt: Date;
    updatedAt: Date;
  }) {
    return {
      ...project,
      createdAt: project.createdAt.toISOString(),
      updatedAt: project.updatedAt.toISOString(),
    };
  }
}
