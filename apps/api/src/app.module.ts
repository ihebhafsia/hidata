import { Module, type MiddlewareConsumer, type NestModule } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';

import { AuditModule } from './audit/audit.module';
import { AiModule } from './ai/ai.module';
import { AuthModule } from './auth/auth.module';
import { RequestIdMiddleware } from './common/request-id';
import { SecurityMiddleware } from './common/security.middleware';
import { validateApiEnvironment } from './config/environment';
import { DatasetsModule } from './datasets/datasets.module';
import { DashboardsModule } from './dashboards/dashboards.module';
import { HealthModule } from './health/health.module';
import { InfrastructureModule } from './infrastructure/infrastructure.module';
import { JobsModule } from './jobs/jobs.module';
import { ObservabilityMiddleware } from './observability/observability.middleware';
import { ObservabilityModule } from './observability/observability.module';
import { ReportsModule } from './reports/reports.module';
import { WorkspacesModule } from './workspaces/workspaces.module';

@Module({
  imports: [
    ConfigModule.forRoot({
      cache: true,
      isGlobal: true,
      validate: validateApiEnvironment,
    }),
    InfrastructureModule,
    JobsModule,
    ObservabilityModule,
    AuditModule,
    AiModule,
    AuthModule,
    WorkspacesModule,
    DatasetsModule,
    DashboardsModule,
    ReportsModule,
    HealthModule,
  ],
})
export class AppModule implements NestModule {
  public configure(consumer: MiddlewareConsumer): void {
    consumer
      .apply(RequestIdMiddleware, SecurityMiddleware, ObservabilityMiddleware)
      .forRoutes('{*path}');
  }
}
