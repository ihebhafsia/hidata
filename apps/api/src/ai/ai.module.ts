import { Module } from '@nestjs/common';

import { AuthModule } from '../auth/auth.module';
import { DashboardsModule } from '../dashboards/dashboards.module';
import { DatasetsModule } from '../datasets/datasets.module';
import { WorkspaceAccessGuard } from '../workspaces/workspace-access.guard';
import { AiAnalystService } from './ai-analyst.service';
import { AI_PROVIDER } from './ai.contracts';
import { AiController } from './ai.controller';
import { AiProviderService } from './ai-provider.service';

@Module({
  imports: [AuthModule, DatasetsModule, DashboardsModule],
  controllers: [AiController],
  providers: [
    AiAnalystService,
    AiProviderService,
    WorkspaceAccessGuard,
    { provide: AI_PROVIDER, useExisting: AiProviderService },
  ],
})
export class AiModule {}
