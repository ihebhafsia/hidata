import { randomBytes } from 'node:crypto';

import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

import { AuditService } from '../audit/audit.service';
import { ApiHttpException } from '../common/api-http-exception';
import { createSlug } from '../common/slug';
import type { ApiEnvironment } from '../config/environment';
import { DatabaseService } from '../infrastructure/database.service';
import type { ForgotPasswordDto, LoginDto, RegisterDto, ResetPasswordDto } from './auth.dto';
import type { AuthenticatedUser, RequestMetadata, SessionTokens } from './auth.types';
import { AccountEmailDelivery } from './delivery.service';
import { PasswordHasherService } from './password-hasher.service';
import { TokenService } from './token.service';

interface AuthenticationResult {
  user: AuthenticatedUser;
  tokens: SessionTokens;
  workspace?: { id: string; name: string; slug: string; role: 'OWNER' };
}

@Injectable()
export class AuthService {
  public constructor(
    @Inject(DatabaseService) private readonly database: DatabaseService,
    @Inject(PasswordHasherService) private readonly passwords: PasswordHasherService,
    @Inject(TokenService) private readonly tokens: TokenService,
    @Inject(AuditService) private readonly audit: AuditService,
    @Inject(AccountEmailDelivery) private readonly delivery: AccountEmailDelivery,
    @Inject(ConfigService) private readonly config: ConfigService<ApiEnvironment, true>,
  ) {}

  public async register(
    input: RegisterDto,
    request: RequestMetadata,
  ): Promise<AuthenticationResult> {
    const passwordHash = await this.passwords.hash(input.password);
    const email = input.email.trim().toLowerCase();
    const name = input.name.trim();
    const workspaceName = `${name.split(/\s+/)[0]}'s Workspace`;

    let created: { user: AuthenticatedUser; workspace: { id: string; name: string; slug: string } };
    try {
      created = await this.database.$transaction(async (transaction) => {
        const user = await transaction.user.create({
          data: { email, name, passwordHash },
          select: { id: true, email: true, name: true, emailVerifiedAt: true },
        });
        const workspace = await transaction.workspace.create({
          data: {
            name: workspaceName,
            slug: createSlug(workspaceName),
            createdById: user.id,
            members: { create: { userId: user.id, role: 'OWNER' } },
          },
          select: { id: true, name: true, slug: true },
        });
        return { user, workspace };
      });
    } catch (error) {
      if (this.isUniqueConflict(error)) {
        throw new ApiHttpException(
          HttpStatus.CONFLICT,
          'EMAIL_ALREADY_REGISTERED',
          'An account with this email already exists.',
        );
      }
      throw error;
    }

    const session = await this.tokens.issue(created.user, request);
    await this.audit.record(
      {
        action: 'auth.registered',
        actorId: created.user.id,
        workspaceId: created.workspace.id,
        targetType: 'User',
        targetId: created.user.id,
      },
      request,
    );
    return { ...created, workspace: { ...created.workspace, role: 'OWNER' }, tokens: session };
  }

  public async login(input: LoginDto, request: RequestMetadata): Promise<AuthenticationResult> {
    const user = await this.database.user.findUnique({
      where: { email: input.email.trim().toLowerCase() },
      select: { id: true, email: true, name: true, emailVerifiedAt: true, passwordHash: true },
    });
    const valid = await this.passwords.verifyOrDummy(user?.passwordHash, input.password);
    if (!user || !valid) {
      await this.audit.record(
        {
          action: 'auth.login.failed',
          actorId: user?.id ?? null,
          targetType: 'User',
          targetId: user?.id ?? null,
          metadata: { reason: 'invalid_credentials' },
        },
        request,
      );
      throw new ApiHttpException(
        HttpStatus.UNAUTHORIZED,
        'INVALID_CREDENTIALS',
        'Email or password is incorrect.',
      );
    }

    const publicUser: AuthenticatedUser = {
      id: user.id,
      email: user.email,
      name: user.name,
      emailVerifiedAt: user.emailVerifiedAt,
    };
    const session = await this.tokens.issue(publicUser, request);
    await this.audit.record(
      { action: 'auth.login.succeeded', actorId: user.id, targetType: 'User', targetId: user.id },
      request,
    );
    return { user: publicUser, tokens: session };
  }

  public async refresh(rawToken: string, request: RequestMetadata): Promise<AuthenticationResult> {
    const session = await this.tokens.rotate(rawToken, request);
    return { user: session.user, tokens: session };
  }

  public async logout(rawToken: string | undefined, request: RequestMetadata): Promise<void> {
    const actorId = rawToken ? await this.tokens.revokeFamily(rawToken, 'logout') : null;
    await this.audit.record(
      { action: 'auth.logout', actorId, targetType: 'RefreshToken' },
      request,
    );
  }

  public async requestEmailVerification(
    user: AuthenticatedUser,
    request: RequestMetadata,
  ): Promise<void> {
    if (user.emailVerifiedAt) return;
    const rawToken = this.generateAccountToken();
    const expiresAt = new Date(
      Date.now() +
        this.config.get('EMAIL_VERIFICATION_TTL_HOURS', { infer: true }) * 60 * 60 * 1_000,
    );
    await this.database.$transaction([
      this.database.emailVerificationToken.updateMany({
        where: { userId: user.id, consumedAt: null },
        data: { consumedAt: new Date() },
      }),
      this.database.emailVerificationToken.create({
        data: {
          userId: user.id,
          tokenHash: this.tokens.hashToken(rawToken),
          expiresAt,
        },
      }),
    ]);
    await this.delivery.sendEmailVerification(user.email, rawToken);
    await this.audit.record(
      {
        action: 'auth.email_verification.requested',
        actorId: user.id,
        targetType: 'User',
        targetId: user.id,
      },
      request,
    );
  }

  public async confirmEmail(rawToken: string, request: RequestMetadata): Promise<void> {
    const now = new Date();
    const userId = await this.database.$transaction(async (transaction) => {
      const token = await transaction.emailVerificationToken.findUnique({
        where: { tokenHash: this.tokens.hashToken(rawToken) },
      });
      if (!token || token.consumedAt || token.expiresAt <= now) return null;
      const claimed = await transaction.emailVerificationToken.updateMany({
        where: { id: token.id, consumedAt: null, expiresAt: { gt: now } },
        data: { consumedAt: now },
      });
      if (claimed.count !== 1) return null;
      await transaction.user.update({
        where: { id: token.userId },
        data: { emailVerifiedAt: now },
      });
      return token.userId;
    });
    if (!userId) {
      throw new ApiHttpException(
        HttpStatus.BAD_REQUEST,
        'INVALID_VERIFICATION_TOKEN',
        'The verification token is invalid or expired.',
      );
    }
    await this.audit.record(
      { action: 'auth.email_verified', actorId: userId, targetType: 'User', targetId: userId },
      request,
    );
  }

  public async forgotPassword(input: ForgotPasswordDto, request: RequestMetadata): Promise<void> {
    const user = await this.database.user.findUnique({
      where: { email: input.email.trim().toLowerCase() },
      select: { id: true, email: true },
    });
    if (user) {
      const rawToken = this.generateAccountToken();
      const expiresAt = new Date(
        Date.now() + this.config.get('PASSWORD_RESET_TTL_MINUTES', { infer: true }) * 60 * 1_000,
      );
      await this.database.$transaction([
        this.database.passwordResetToken.updateMany({
          where: { userId: user.id, consumedAt: null },
          data: { consumedAt: new Date() },
        }),
        this.database.passwordResetToken.create({
          data: { userId: user.id, tokenHash: this.tokens.hashToken(rawToken), expiresAt },
        }),
      ]);
      await this.delivery.sendPasswordReset(user.email, rawToken);
      await this.audit.record(
        {
          action: 'auth.password_reset.requested',
          actorId: user.id,
          targetType: 'User',
          targetId: user.id,
        },
        request,
      );
    }
  }

  public async resetPassword(input: ResetPasswordDto, request: RequestMetadata): Promise<void> {
    const passwordHash = await this.passwords.hash(input.password);
    const now = new Date();
    const userId = await this.database.$transaction(async (transaction) => {
      const token = await transaction.passwordResetToken.findUnique({
        where: { tokenHash: this.tokens.hashToken(input.token) },
      });
      if (!token || token.consumedAt || token.expiresAt <= now) return null;
      const claimed = await transaction.passwordResetToken.updateMany({
        where: { id: token.id, consumedAt: null, expiresAt: { gt: now } },
        data: { consumedAt: now },
      });
      if (claimed.count !== 1) return null;
      await transaction.user.update({ where: { id: token.userId }, data: { passwordHash } });
      await transaction.refreshToken.updateMany({
        where: { userId: token.userId, revokedAt: null },
        data: { revokedAt: now, revokedReason: 'password_reset' },
      });
      return token.userId;
    });
    if (!userId) {
      throw new ApiHttpException(
        HttpStatus.BAD_REQUEST,
        'INVALID_PASSWORD_RESET_TOKEN',
        'The password reset token is invalid or expired.',
      );
    }
    await this.audit.record(
      {
        action: 'auth.password_reset.completed',
        actorId: userId,
        targetType: 'User',
        targetId: userId,
      },
      request,
    );
  }

  private generateAccountToken(): string {
    return randomBytes(32).toString('base64url');
  }

  private isUniqueConflict(error: unknown): boolean {
    return typeof error === 'object' && error !== null && 'code' in error && error.code === 'P2002';
  }
}
