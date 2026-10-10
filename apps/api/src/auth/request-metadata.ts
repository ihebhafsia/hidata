import type { Request } from 'express';

import type { RequestWithId } from '../common/request-id';
import type { RequestMetadata } from './auth.types';

export function getRequestMetadata(request: Request & RequestWithId): RequestMetadata {
  const forwarded = request.header('x-forwarded-for')?.split(',')[0]?.trim();
  const ipAddress = (forwarded || request.ip || request.socket.remoteAddress || '').slice(0, 45);
  const userAgent = (request.header('user-agent') ?? '').slice(0, 512);

  return {
    ipAddress: ipAddress || null,
    requestId: request.requestId ?? null,
    userAgent: userAgent || null,
  };
}
