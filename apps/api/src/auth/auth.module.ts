import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';

import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { AccountEmailDelivery, DisabledAccountEmailDelivery } from './delivery.service';
import { JwtAuthGuard } from './jwt-auth.guard';
import { PasswordHasherService } from './password-hasher.service';
import { TokenService } from './token.service';

@Module({
  imports: [JwtModule.register({})],
  controllers: [AuthController],
  providers: [
    AuthService,
    TokenService,
    PasswordHasherService,
    JwtAuthGuard,
    { provide: AccountEmailDelivery, useClass: DisabledAccountEmailDelivery },
  ],
  exports: [JwtAuthGuard, JwtModule],
})
export class AuthModule {}
