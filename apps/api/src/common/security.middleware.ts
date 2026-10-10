import { Inject, Injectable, type NestMiddleware } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { NextFunction, Request, Response } from 'express';

import type { ApiEnvironment } from '../config/environment';
import { RedisService } from '../infrastructure/redis.service';
import type { RequestWithId } from './request-id';

@Injectable()
export class SecurityMiddleware implements NestMiddleware {
  public constructor(
    @Inject(ConfigService) private readonly config: ConfigService<ApiEnvironment, true>,
    @Inject(RedisService) private readonly redis: RedisService,
  ) {}

  public async use(
    request: Request & RequestWithId,
    response: Response,
    next: NextFunction,
  ): Promise<void> {
    if (!this.originAllowed(request)) {
      response.status(403).json({
        error: {
          code: 'ORIGIN_NOT_ALLOWED',
          message: 'Request origin is not allowed.',
          request_id: request.requestId,
          details: null,
        },
      });
      return;
    }
    const window = this.config.get('RATE_LIMIT_WINDOW_SECONDS', { infer: true });
    const route = request.originalUrl ?? request.path;
    const authRoute = route.startsWith('/api/auth/') || route.startsWith('/auth/');
    const maximum = authRoute
      ? this.config.get('AUTH_RATE_LIMIT_MAX_REQUESTS', { infer: true })
      : this.config.get('RATE_LIMIT_MAX_REQUESTS', { infer: true });
    const address = request.ip || request.socket.remoteAddress || 'unknown';
    const bucket = Math.floor(Date.now() / (window * 1_000));
    try {
      const count = await this.redis.incrementWithExpiry(
        `rate:${authRoute ? 'auth' : 'api'}:${address}:${bucket}`,
        window + 1,
      );
      response.setHeader('RateLimit-Limit', maximum);
      response.setHeader('RateLimit-Remaining', Math.max(0, maximum - count));
      if (count > maximum) {
        response.setHeader('Retry-After', window);
        response.status(429).json({
          error: {
            code: 'RATE_LIMITED',
            message: 'Too many requests. Try again later.',
            request_id: request.requestId,
            details: null,
          },
        });
        return;
      }
    } catch {
      if (authRoute) {
        response.status(503).json({
          error: {
            code: 'RATE_LIMIT_UNAVAILABLE',
            message: 'Authentication is temporarily unavailable.',
            request_id: request.requestId,
            details: null,
          },
        });
        return;
      }
    }
    next();
  }

  private originAllowed(request: Request): boolean {
    if (['GET', 'HEAD', 'OPTIONS'].includes(request.method)) return true;
    const origin = request.get('origin');
    if (!origin) return true;
    return this.config.get('CORS_ORIGINS', { infer: true }).includes(origin);
  }
}
