import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import type { CanActivate, ExecutionContext } from '@nestjs/common';

import { ApiHttpException } from '../common/api-http-exception';
import type { ApiEnvironment } from '../config/environment';
import { DatabaseService } from '../infrastructure/database.service';
import type { AccessTokenPayload, AuthenticatedRequest } from './auth.types';

@Injectable()
export class JwtAuthGuard implements CanActivate {
  public constructor(
    @Inject(JwtService) private readonly jwt: JwtService,
    @Inject(ConfigService) private readonly config: ConfigService<ApiEnvironment, true>,
    @Inject(DatabaseService) private readonly database: DatabaseService,
  ) {}

  public async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const token = this.extractToken(request);
    if (!token) {
      throw new ApiHttpException(
        HttpStatus.UNAUTHORIZED,
        'AUTH_REQUIRED',
        'Authentication required.',
      );
    }

    try {
      const payload = await this.jwt.verifyAsync<AccessTokenPayload>(token, {
        secret: this.config.get('JWT_ACCESS_SECRET', { infer: true }),
        issuer: this.config.get('JWT_ISSUER', { infer: true }),
        audience: this.config.get('JWT_AUDIENCE', { infer: true }),
        algorithms: ['HS256'],
      });
      if (payload.type !== 'access' || !payload.sub) throw new Error('Unexpected token type');

      const user = await this.database.user.findUnique({
        where: { id: payload.sub },
        select: { id: true, email: true, name: true, emailVerifiedAt: true },
      });
      if (!user) throw new Error('User no longer exists');
      request.user = user;
      return true;
    } catch {
      throw new ApiHttpException(
        HttpStatus.UNAUTHORIZED,
        'INVALID_ACCESS_TOKEN',
        'The access token is invalid or expired.',
      );
    }
  }

  private extractToken(request: AuthenticatedRequest): string | undefined {
    const authorization = request.header('authorization');
    if (authorization?.startsWith('Bearer ')) return authorization.slice(7).trim();
    return request.cookies?.hidata_access;
  }
}
