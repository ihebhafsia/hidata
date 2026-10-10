import { Global, Module } from '@nestjs/common';
import { APP_INTERCEPTOR } from '@nestjs/core';

import { AuditService } from './audit.service';
import { GovernanceAuditInterceptor } from './governance-audit.interceptor';

@Global()
@Module({
  providers: [AuditService, { provide: APP_INTERCEPTOR, useClass: GovernanceAuditInterceptor }],
  exports: [AuditService],
})
export class AuditModule {}
