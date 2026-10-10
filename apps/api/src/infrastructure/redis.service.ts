import { Inject, Injectable, type OnModuleDestroy } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import Redis from 'ioredis';

import type { ApiEnvironment } from '../config/environment';

@Injectable()
export class RedisService implements OnModuleDestroy {
  private readonly client: Redis;

  public constructor(@Inject(ConfigService) config: ConfigService<ApiEnvironment, true>) {
    this.client = new Redis(config.get('REDIS_URL', { infer: true }), {
      connectTimeout: config.get('HEALTH_CHECK_TIMEOUT_MS', { infer: true }),
      enableOfflineQueue: false,
      lazyConnect: true,
      maxRetriesPerRequest: 1,
    });
  }

  public async ping(): Promise<void> {
    if (this.client.status === 'wait') {
      await this.client.connect();
    }
    const result = await this.client.ping();
    if (result !== 'PONG') {
      throw new Error('Unexpected Redis response');
    }
  }

  public async incrementWithExpiry(key: string, ttlSeconds: number): Promise<number> {
    if (this.client.status === 'wait') await this.client.connect();
    const transaction = this.client.multi().incr(key).expire(key, ttlSeconds, 'NX');
    const result = await transaction.exec();
    return Number(result?.[0]?.[1] ?? 0);
  }

  public async getJson<T>(key: string): Promise<T | null> {
    if (this.client.status === 'wait') await this.client.connect();
    const value = await this.client.get(key);
    return value ? (JSON.parse(value) as T) : null;
  }

  public async setJson(key: string, value: unknown, ttlSeconds: number): Promise<void> {
    if (this.client.status === 'wait') await this.client.connect();
    await this.client.set(key, JSON.stringify(value), 'EX', ttlSeconds);
  }

  public async delete(key: string): Promise<void> {
    if (this.client.status === 'wait') await this.client.connect();
    await this.client.del(key);
  }

  public onModuleDestroy(): void {
    this.client.disconnect(false);
  }
}
