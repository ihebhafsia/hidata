import { randomUUID } from 'node:crypto';
import { AsyncLocalStorage } from 'node:async_hooks';

import { Injectable, type NestMiddleware } from '@nestjs/common';
import type { NextFunction, Request, Response } from 'express';

const REQUEST_ID_PATTERN = /^[A-Za-z0-9._-]{1,128}$/;
const REQUEST_ID_HEADER = 'x-request-id';
const TRACEPARENT_PATTERN = /^00-([0-9a-f]{32})-([0-9a-f]{16})-0[01]$/;

export interface TelemetryContext {
  requestId: string;
  traceId: string;
  spanId: string;
}

const telemetryStorage = new AsyncLocalStorage<TelemetryContext>();

export function currentTelemetryContext(): TelemetryContext | undefined {
  return telemetryStorage.getStore();
}

export function currentTraceparent(): string | undefined {
  const context = currentTelemetryContext();
  return context ? `00-${context.traceId}-${context.spanId}-01` : undefined;
}

export interface RequestWithId extends Request {
  requestId?: string;
}

export function getRequestId(request: RequestWithId): string {
  return request.requestId ?? randomUUID();
}

@Injectable()
export class RequestIdMiddleware implements NestMiddleware {
  public use(request: RequestWithId, response: Response, next: NextFunction): void {
    const candidate = request.header(REQUEST_ID_HEADER) ?? '';
    const requestId = REQUEST_ID_PATTERN.test(candidate) ? candidate : randomUUID();
    request.requestId = requestId;
    response.setHeader(REQUEST_ID_HEADER, requestId);
    const incoming = request.header('traceparent')?.toLowerCase() ?? '';
    const parsed = TRACEPARENT_PATTERN.exec(incoming);
    const traceId = parsed?.[1] ?? randomUUID().replaceAll('-', '');
    const spanId = randomUUID().replaceAll('-', '').slice(0, 16);
    response.setHeader('traceparent', `00-${traceId}-${spanId}-01`);
    telemetryStorage.run({ requestId, traceId, spanId }, next);
  }
}
