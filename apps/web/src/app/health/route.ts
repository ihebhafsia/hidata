import { randomUUID } from 'node:crypto';

import type { HealthResponse } from '@hidata/types';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

const REQUEST_ID_PATTERN = /^[A-Za-z0-9._-]{1,128}$/;

export function GET(request: Request): Response {
  const candidate = request.headers.get('x-request-id') ?? '';
  const requestId = REQUEST_ID_PATTERN.test(candidate) ? candidate : randomUUID();
  const body: HealthResponse = {
    status: 'healthy',
    service: 'hidata-web',
    version: '0.1.0',
  };

  return Response.json(body, {
    headers: {
      'cache-control': 'no-store',
      'x-request-id': requestId,
    },
  });
}
