import { Inject, Injectable, Logger } from '@nestjs/common';
import type { Prisma } from '@hidata/database';

import type { RequestMetadata } from '../auth/auth.types';
import { DatabaseService } from '../infrastructure/database.service';

export interface AuditEvent {
  action: string;
  actorId?: string | null;
  workspaceId?: string | null;
  targetType?: string | null;
  targetId?: string | null;
  metadata?: Record<string, unknown>;
}

@Injectable()
export class AuditService {
  private readonly logger = new Logger(AuditService.name);

  public constructor(@Inject(DatabaseService) private readonly database: DatabaseService) {}

  public async record(event: AuditEvent, request?: RequestMetadata): Promise<void> {
    try {
      await this.database.auditLog.create({
        data: {
          action: event.action,
          actorId: event.actorId ?? null,
          workspaceId: event.workspaceId ?? null,
          targetType: event.targetType ?? null,
          targetId: event.targetId ?? null,
          requestId: request?.requestId ?? null,
          ipAddress: request?.ipAddress ?? null,
          userAgent: request?.userAgent ?? null,
          ...(event.metadata ? { metadata: event.metadata as Prisma.InputJsonValue } : {}),
        },
      });
    } catch (error) {
      const reason = error instanceof Error ? error.message : 'unknown persistence error';
      this.logger.warn(`Audit event ${event.action} could not be persisted: ${reason}`);
    }
  }

  public async list(workspaceId: string, cursor?: string, limit = 50) {
    const records = await this.database.auditLog.findMany({
      where: { workspaceId },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: limit + 1,
      ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
      include: { actor: { select: { id: true, name: true, email: true } } },
    });
    const hasMore = records.length > limit;
    const items = records.slice(0, limit);
    return { items, nextCursor: hasMore ? (items.at(-1)?.id ?? null) : null };
  }
}
