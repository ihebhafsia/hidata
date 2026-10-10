import { Global, Module } from '@nestjs/common';

import { AnalyticsClientService } from './analytics-client.service';
import { DatabaseService } from './database.service';
import { OBJECT_STORAGE } from './object-storage.port';
import { RedisService } from './redis.service';
import { S3ObjectStorageService } from './s3-object-storage.service';

@Global()
@Module({
  providers: [
    DatabaseService,
    RedisService,
    AnalyticsClientService,
    S3ObjectStorageService,
    { provide: OBJECT_STORAGE, useExisting: S3ObjectStorageService },
  ],
  exports: [DatabaseService, RedisService, AnalyticsClientService, OBJECT_STORAGE],
})
export class InfrastructureModule {}
