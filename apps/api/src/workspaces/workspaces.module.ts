import { Module } from '@nestjs/common';

import { AuthModule } from '../auth/auth.module';
import { AuditController } from '../audit/audit.controller';
import { CollaborationController } from './collaboration.controller';
import { CollaborationService } from './collaboration.service';
import { ProjectsController } from './projects.controller';
import { ProjectsService } from './projects.service';
import { WorkspaceAccessGuard } from './workspace-access.guard';
import { WorkspacesController } from './workspaces.controller';
import { WorkspacesService } from './workspaces.service';

@Module({
  imports: [AuthModule],
  controllers: [WorkspacesController, ProjectsController, CollaborationController, AuditController],
  providers: [WorkspacesService, ProjectsService, CollaborationService, WorkspaceAccessGuard],
})
export class WorkspacesModule {}
