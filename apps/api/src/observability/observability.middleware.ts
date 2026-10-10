import { Inject, Injectable, type NestMiddleware } from '@nestjs/common';
import type { NextFunction, Response } from 'express';

import { currentTelemetryContext, type RequestWithId } from '../common/request-id';
import { MetricsService } from './metrics.service';

@Injectable()
export class ObservabilityMiddleware implements NestMiddleware {
  public constructor(@Inject(MetricsService) private readonly metrics: MetricsService) {}

  public use(request: RequestWithId, response: Response, next: NextFunction): void {
    const started = process.hrtime.bigint();
    response.once('finish', () => {
      const durationSeconds = Number(process.hrtime.bigint() - started) / 1_000_000_000;
      const route = request.route?.path ? String(request.route.path) : request.path;
      this.metrics.observeRequest(request.method, route, response.statusCode, durationSeconds);
      const context = currentTelemetryContext();
      process.stdout.write(
        `${JSON.stringify({ timestamp: new Date().toISOString(), level: 'info', service: 'hidata-api', event: 'http_request', request_id: request.requestId, trace_id: context?.traceId, method: request.method, path: request.path, status: response.statusCode, duration_ms: Math.round(durationSeconds * 1000) })}\n`,
      );
    });
    next();
  }
}
