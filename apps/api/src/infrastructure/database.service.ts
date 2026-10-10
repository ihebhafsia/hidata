import { Inject, Injectable, type OnModuleDestroy } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaClient } from '@hidata/database';

import type { ApiEnvironment } from '../config/environment';

@Injectable()
export class DatabaseService extends PrismaClient implements OnModuleDestroy {
  public constructor(@Inject(ConfigService) config: ConfigService<ApiEnvironment, true>) {
    super({
      datasources: {
        db: { url: config.get('DATABASE_URL', { infer: true }) },
      },
    });
  }

  public async ping(): Promise<void> {
    await this.$queryRaw`SELECT 1`;
  }

  public async onModuleDestroy(): Promise<void> {
    await this.$disconnect();
  }
}
