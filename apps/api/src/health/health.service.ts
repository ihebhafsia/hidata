import { Inject, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { ReadinessCheck, ReadinessResponse } from '@hidata/types';

import type { ApiEnvironment } from '../config/environment';
import { AnalyticsClientService } from '../infrastructure/analytics-client.service';
import { DatabaseService } from '../infrastructure/database.service';
import { OBJECT_STORAGE, type ObjectStoragePort } from '../infrastructure/object-storage.port';
import { RedisService } from '../infrastructure/redis.service';

type DependencyCheck = () => Promise<void>;

@Injectable()
export class HealthService {
  public constructor(
    @Inject(DatabaseService) private readonly database: DatabaseService,
    @Inject(RedisService) private readonly redis: RedisService,
    @Inject(OBJECT_STORAGE) private readonly storage: ObjectStoragePort,
    @Inject(AnalyticsClientService) private readonly analytics: AnalyticsClientService,
    @Inject(ConfigService) private readonly config: ConfigService<ApiEnvironment, true>,
  ) {}

  public async readiness(): Promise<ReadinessResponse> {
    const checks = await Promise.all([
      this.checkDependency('postgresql', () => this.database.ping()),
      this.checkDependency('redis', () => this.redis.ping()),
      this.checkDependency('object_storage', () => this.storage.ping()),
      this.checkDependency('analytics', () => this.analytics.ping()),
    ]);
    const checkMap = Object.fromEntries(checks);
    const ready = Object.values(checkMap).every((check) => check.status === 'up');

    return {
      status: ready ? 'ready' : 'not_ready',
      service: 'hidata-api',
      version: this.config.get('API_VERSION', { infer: true }),
      checks: checkMap,
    };
  }

  private async checkDependency(
    name: string,
    check: DependencyCheck,
  ): Promise<readonly [string, ReadinessCheck]> {
    const startedAt = performance.now();
    const timeoutMs = this.config.get('HEALTH_CHECK_TIMEOUT_MS', { infer: true });

    try {
      await Promise.race([
        check(),
        new Promise<never>((_resolve, reject) => {
          const timeout = setTimeout(() => reject(new Error('timeout')), timeoutMs);
          timeout.unref();
        }),
      ]);
      return [
        name,
        {
          status: 'up',
          detail: null,
          latency_ms: Math.round(performance.now() - startedAt),
        },
      ];
    } catch {
      return [
        name,
        {
          status: 'down',
          detail: 'unavailable',
          latency_ms: Math.round(performance.now() - startedAt),
        },
      ];
    }
  }
}
