import { ConfigService } from '@nestjs/config';
import { describe, expect, it, vi } from 'vitest';

import type { ApiEnvironment } from '../src/config/environment';
import { HealthController } from '../src/health/health.controller';
import { HealthService } from '../src/health/health.service';
import type { DatabaseService } from '../src/infrastructure/database.service';
import type { AnalyticsClientService } from '../src/infrastructure/analytics-client.service';
import type { ObjectStoragePort } from '../src/infrastructure/object-storage.port';
import type { RedisService } from '../src/infrastructure/redis.service';

function healthyDependencies() {
  return {
    storage: { ping: vi.fn().mockResolvedValue(undefined) } as unknown as ObjectStoragePort,
    analytics: {
      ping: vi.fn().mockResolvedValue(undefined),
    } as unknown as AnalyticsClientService,
  };
}

function createConfig(): ConfigService<ApiEnvironment, true> {
  return new ConfigService<ApiEnvironment, true>({
    API_HOST: '127.0.0.1',
    API_PORT: 3001,
    API_VERSION: '0.1.0-test',
    CORS_ORIGINS: ['http://localhost:3000'],
    DATABASE_URL: 'postgresql://user:password@localhost:5432/hidata',
    HEALTH_CHECK_TIMEOUT_MS: 100,
    NODE_ENV: 'test',
    REDIS_URL: 'redis://localhost:6379',
  });
}

describe('health contracts', () => {
  it('reports process liveness without touching dependencies', () => {
    const database = { ping: vi.fn() } as unknown as DatabaseService;
    const redis = { ping: vi.fn() } as unknown as RedisService;
    const { storage, analytics } = healthyDependencies();
    const config = createConfig();
    const service = new HealthService(database, redis, storage, analytics, config);
    const controller = new HealthController(service, config);

    expect(controller.liveness()).toEqual({
      status: 'healthy',
      service: 'hidata-api',
      version: '0.1.0-test',
    });
    expect(database.ping).not.toHaveBeenCalled();
    expect(redis.ping).not.toHaveBeenCalled();
  });

  it('reports ready only when PostgreSQL and Redis respond', async () => {
    const database = { ping: vi.fn().mockResolvedValue(undefined) } as unknown as DatabaseService;
    const redis = { ping: vi.fn().mockResolvedValue(undefined) } as unknown as RedisService;
    const { storage, analytics } = healthyDependencies();
    const service = new HealthService(database, redis, storage, analytics, createConfig());

    const result = await service.readiness();

    expect(result.status).toBe('ready');
    expect(result.checks.postgresql?.status).toBe('up');
    expect(result.checks.redis?.status).toBe('up');
    expect(result.checks.object_storage?.status).toBe('up');
    expect(result.checks.analytics?.status).toBe('up');
  });

  it('reports not ready without leaking a dependency error', async () => {
    const database = {
      ping: vi.fn().mockRejectedValue(new Error('password=do-not-leak')),
    } as unknown as DatabaseService;
    const redis = { ping: vi.fn().mockResolvedValue(undefined) } as unknown as RedisService;
    const { storage, analytics } = healthyDependencies();
    const service = new HealthService(database, redis, storage, analytics, createConfig());

    const result = await service.readiness();

    expect(result.status).toBe('not_ready');
    expect(result.checks.postgresql).toMatchObject({ status: 'down', detail: 'unavailable' });
    expect(JSON.stringify(result)).not.toContain('do-not-leak');
  });
});
