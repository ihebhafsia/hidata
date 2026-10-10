import { createHash, randomBytes, randomUUID } from 'node:crypto';

import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';

import { AuditService } from '../audit/audit.service';
import { ApiHttpException } from '../common/api-http-exception';
import type { ApiEnvironment } from '../config/environment';
import { DatabaseService } from '../infrastructure/database.service';
import type {
  AccessTokenPayload,
  AuthenticatedUser,
  RequestMetadata,
  SessionTokens,
} from './auth.types';

type RotationResult =
  | { kind: 'success'; refreshToken: string; expiresAt: Date; user: AuthenticatedUser }
  | { kind: 'invalid' }
  | { kind: 'reuse'; actorId: string };

@Injectable()
export class TokenService {
  public constructor(
    @Inject(DatabaseService) private readonly database: DatabaseService,
    @Inject(JwtService) private readonly jwt: JwtService,
    @Inject(ConfigService) private readonly config: ConfigService<ApiEnvironment, true>,
    @Inject(AuditService) private readonly audit: AuditService,
  ) {}

  public async issue(user: AuthenticatedUser, request: RequestMetadata): Promise<SessionTokens> {
    const rawToken = this.generateOpaqueToken();
    const expiresAt = this.refreshExpiry();
    await this.database.refreshToken.create({
      data: {
        userId: user.id,
        tokenHash: this.hashToken(rawToken),
        expiresAt,
        createdByIp: request.ipAddress,
        userAgent: request.userAgent,
      },
    });

    return {
      accessToken: await this.signAccessToken(user),
      accessTokenExpiresIn: this.config.get('ACCESS_TOKEN_TTL_SECONDS', { infer: true }),
      refreshToken: rawToken,
      refreshTokenExpiresAt: expiresAt,
    };
  }

  public async rotate(
    rawToken: string,
    request: RequestMetadata,
  ): Promise<SessionTokens & { user: AuthenticatedUser }> {
    const tokenHash = this.hashToken(rawToken);
    const nextRawToken = this.generateOpaqueToken();
    const nextHash = this.hashToken(nextRawToken);
    const nextExpiresAt = this.refreshExpiry();
    const now = new Date();

    const result = await this.database.$transaction<RotationResult>(async (transaction) => {
      const current = await transaction.refreshToken.findUnique({
        where: { tokenHash },
        include: {
          user: {
            select: { id: true, email: true, name: true, emailVerifiedAt: true },
          },
        },
      });

      if (!current) return { kind: 'invalid' };

      if (current.revokedAt || current.replacedById) {
        await transaction.refreshToken.updateMany({
          where: { familyId: current.familyId, revokedAt: null },
          data: { revokedAt: now, revokedReason: 'reuse_detected' },
        });
        return { kind: 'reuse', actorId: current.userId };
      }

      if (current.expiresAt <= now) {
        await transaction.refreshToken.updateMany({
          where: { id: current.id, revokedAt: null },
          data: { revokedAt: now, revokedReason: 'expired' },
        });
        return { kind: 'invalid' };
      }

      const next = await transaction.refreshToken.create({
        data: {
          userId: current.userId,
          familyId: current.familyId,
          tokenHash: nextHash,
          expiresAt: nextExpiresAt,
          createdByIp: request.ipAddress,
          userAgent: request.userAgent,
        },
      });
      const claimed = await transaction.refreshToken.updateMany({
        where: { id: current.id, revokedAt: null, replacedById: null },
        data: { revokedAt: now, revokedReason: 'rotated', replacedById: next.id },
      });

      if (claimed.count !== 1) {
        await transaction.refreshToken.delete({ where: { id: next.id } });
        await transaction.refreshToken.updateMany({
          where: { familyId: current.familyId, revokedAt: null },
          data: { revokedAt: now, revokedReason: 'reuse_detected' },
        });
        return { kind: 'reuse', actorId: current.userId };
      }

      return {
        kind: 'success',
        refreshToken: nextRawToken,
        expiresAt: nextExpiresAt,
        user: current.user,
      };
    });

    if (result.kind === 'reuse') {
      await this.audit.record(
        {
          action: 'auth.token.reuse_detected',
          actorId: result.actorId,
          targetType: 'RefreshToken',
        },
        request,
      );
      throw new ApiHttpException(
        HttpStatus.UNAUTHORIZED,
        'REFRESH_TOKEN_REUSED',
        'This session has been revoked. Sign in again.',
      );
    }
    if (result.kind === 'invalid') {
      throw new ApiHttpException(
        HttpStatus.UNAUTHORIZED,
        'INVALID_REFRESH_TOKEN',
        'The refresh token is invalid or expired.',
      );
    }

    await this.audit.record(
      { action: 'auth.token.refreshed', actorId: result.user.id, targetType: 'RefreshToken' },
      request,
    );
    return {
      accessToken: await this.signAccessToken(result.user),
      accessTokenExpiresIn: this.config.get('ACCESS_TOKEN_TTL_SECONDS', { infer: true }),
      refreshToken: result.refreshToken,
      refreshTokenExpiresAt: result.expiresAt,
      user: result.user,
    };
  }

  public async revokeFamily(rawToken: string, reason: string): Promise<string | null> {
    const current = await this.database.refreshToken.findUnique({
      where: { tokenHash: this.hashToken(rawToken) },
      select: { familyId: true, userId: true },
    });
    if (!current) return null;

    await this.database.refreshToken.updateMany({
      where: { familyId: current.familyId, revokedAt: null },
      data: { revokedAt: new Date(), revokedReason: reason },
    });
    return current.userId;
  }

  public hashToken(rawToken: string): string {
    return createHash('sha256').update(rawToken).digest('hex');
  }

  private async signAccessToken(user: AuthenticatedUser): Promise<string> {
    const payload: AccessTokenPayload = {
      sub: user.id,
      email: user.email,
      type: 'access',
      jti: randomUUID(),
    };
    return this.jwt.signAsync(payload, {
      secret: this.config.get('JWT_ACCESS_SECRET', { infer: true }),
      issuer: this.config.get('JWT_ISSUER', { infer: true }),
      audience: this.config.get('JWT_AUDIENCE', { infer: true }),
      expiresIn: this.config.get('ACCESS_TOKEN_TTL_SECONDS', { infer: true }),
      algorithm: 'HS256',
    });
  }

  private generateOpaqueToken(): string {
    return randomBytes(32).toString('base64url');
  }

  private refreshExpiry(): Date {
    const days = this.config.get('REFRESH_TOKEN_TTL_DAYS', { infer: true });
    return new Date(Date.now() + days * 24 * 60 * 60 * 1_000);
  }
}
