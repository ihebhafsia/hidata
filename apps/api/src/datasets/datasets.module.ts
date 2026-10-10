import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { MulterModule } from '@nestjs/platform-express';

import { AuthModule } from '../auth/auth.module';
import type { ApiEnvironment } from '../config/environment';
import { WorkspaceAccessGuard } from '../workspaces/workspace-access.guard';
import { DatasetsController } from './datasets.controller';
import { DatasetsService } from './datasets.service';

@Module({
  imports: [
    AuthModule,
    MulterModule.registerAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService<ApiEnvironment, true>) => ({
        preservePath: true,
        limits: {
          fileSize: config.get('DATASET_MAX_FILE_BYTES', { infer: true }),
          files: 1,
          fields: 1,
          fieldNameSize: 100,
          fieldSize: 1_024,
        },
      }),
    }),
  ],
  controllers: [DatasetsController],
  providers: [DatasetsService, WorkspaceAccessGuard],
  exports: [DatasetsService],
})
export class DatasetsModule {}
