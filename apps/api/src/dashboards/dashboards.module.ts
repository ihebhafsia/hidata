import { Module } from '@nestjs/common';

import { DatasetsModule } from '../datasets/datasets.module';
import { AuthModule } from '../auth/auth.module';
import { WorkspaceAccessGuard } from '../workspaces/workspace-access.guard';
import { DashboardsController } from './dashboards.controller';
import { DashboardsService } from './dashboards.service';

@Module({
  imports: [AuthModule, DatasetsModule],
  controllers: [DashboardsController],
  providers: [DashboardsService, WorkspaceAccessGuard],
  exports: [DashboardsService],
})
export class DashboardsModule {}
