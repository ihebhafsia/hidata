import {
  CallHandler,
  ExecutionContext,
  Inject,
  Injectable,
  type NestInterceptor,
} from '@nestjs/common';
import type { Observable } from 'rxjs';
import { tap } from 'rxjs/operators';

import type { AuthenticatedRequest } from '../auth/auth.types';
import { getRequestMetadata } from '../auth/request-metadata';
import type { RequestWithId } from '../common/request-id';
import { AuditService } from './audit.service';

@Injectable()
export class GovernanceAuditInterceptor implements NestInterceptor {
  public constructor(@Inject(AuditService) private readonly audit: AuditService) {}

  public intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const request = context.switchToHttp().getRequest<AuthenticatedRequest & RequestWithId>();
    const action = this.action(request.method, request.originalUrl ?? request.url);
    return next.handle().pipe(
      tap(() => {
        if (!action || !request.user) return;
        const workspaceId = this.segment(request.originalUrl ?? request.url, 'workspaces');
        void this.audit.record(
          {
            action,
            actorId: request.user.id,
            workspaceId,
            targetType: 'HttpResource',
            targetId: this.parameter(
              request.params?.datasetId ?? request.params?.dashboardId ?? request.params?.reportId,
            ),
            metadata: { method: request.method },
          },
          getRequestMetadata(request),
        );
      }),
    );
  }

  private action(method: string, url: string): string | null {
    if (method === 'DELETE') return 'resource.deleted';
    if (method !== 'POST' && method !== 'PATCH' && method !== 'PUT') return null;
    if (url.includes('/cleaning/apply')) return 'cleaning.applied';
    if (url.includes('/query/')) return 'query.executed';
    if (url.includes('/reports')) return 'report.generation_requested';
    if (url.includes('/dashboards')) return 'dashboard.changed';
    if (url.includes('/ai/ask')) return 'ai.analysis_requested';
    return null;
  }

  private segment(url: string, marker: string): string | null {
    const parts = (url.split('?', 1)[0] ?? '').split('/');
    const index = parts.indexOf(marker);
    return index >= 0 ? (parts[index + 1] ?? null) : null;
  }

  private parameter(value: string | string[] | undefined): string | null {
    return Array.isArray(value) ? (value[0] ?? null) : (value ?? null);
  }
}
