import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Inject,
  Post,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import type { Request, Response } from 'express';
import type { ApiResponse } from '@hidata/types';

import { ApiHttpException } from '../common/api-http-exception';
import type { RequestWithId } from '../common/request-id';
import type { ApiEnvironment } from '../config/environment';
import {
  ConfirmEmailDto,
  ForgotPasswordDto,
  LoginDto,
  RefreshTokenDto,
  RegisterDto,
  ResetPasswordDto,
} from './auth.dto';
import { AuthService } from './auth.service';
import type { AuthenticatedRequest, AuthenticatedUser, SessionTokens } from './auth.types';
import { CurrentUser } from './current-user.decorator';
import { JwtAuthGuard } from './jwt-auth.guard';
import { getRequestMetadata } from './request-metadata';

interface SessionResponse {
  user: {
    id: string;
    email: string;
    name: string;
    emailVerified: boolean;
    emailVerifiedAt: string | null;
  };
  accessToken: string;
  accessTokenExpiresIn: number;
  refreshTokenExpiresAt: string;
  workspace?: { id: string; name: string; slug: string; role: 'OWNER' };
}

@ApiTags('authentication')
@Controller('auth')
export class AuthController {
  public constructor(
    @Inject(AuthService) private readonly auth: AuthService,
    @Inject(ConfigService) private readonly config: ConfigService<ApiEnvironment, true>,
  ) {}

  @Post('register')
  public async register(
    @Body() input: RegisterDto,
    @Req() request: Request & RequestWithId,
    @Res({ passthrough: true }) response: Response,
  ): Promise<ApiResponse<SessionResponse>> {
    const result = await this.auth.register(input, getRequestMetadata(request));
    this.setSessionCookies(response, result.tokens);
    return { data: this.sessionResponse(result.user, result.tokens, result.workspace) };
  }

  @Post('login')
  @HttpCode(HttpStatus.OK)
  public async login(
    @Body() input: LoginDto,
    @Req() request: Request & RequestWithId,
    @Res({ passthrough: true }) response: Response,
  ): Promise<ApiResponse<SessionResponse>> {
    const result = await this.auth.login(input, getRequestMetadata(request));
    this.setSessionCookies(response, result.tokens);
    return { data: this.sessionResponse(result.user, result.tokens) };
  }

  @Post('refresh')
  @HttpCode(HttpStatus.OK)
  public async refresh(
    @Body() input: RefreshTokenDto,
    @Req() request: Request & RequestWithId & { cookies?: Record<string, string> },
    @Res({ passthrough: true }) response: Response,
  ): Promise<ApiResponse<SessionResponse>> {
    const rawToken = input?.refreshToken ?? request.cookies?.hidata_refresh;
    if (!rawToken) {
      throw new ApiHttpException(
        HttpStatus.UNAUTHORIZED,
        'REFRESH_TOKEN_REQUIRED',
        'A refresh token is required.',
      );
    }
    const result = await this.auth.refresh(rawToken, getRequestMetadata(request));
    this.setSessionCookies(response, result.tokens);
    return { data: this.sessionResponse(result.user, result.tokens) };
  }

  @Post('logout')
  @HttpCode(HttpStatus.OK)
  public async logout(
    @Body() input: RefreshTokenDto,
    @Req() request: Request & RequestWithId & { cookies?: Record<string, string> },
    @Res({ passthrough: true }) response: Response,
  ): Promise<ApiResponse<{ loggedOut: true }>> {
    await this.auth.logout(
      input?.refreshToken ?? request.cookies?.hidata_refresh,
      getRequestMetadata(request),
    );
    this.clearSessionCookies(response);
    return { data: { loggedOut: true } };
  }

  @Get('me')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  public me(@CurrentUser() user: AuthenticatedUser): ApiResponse<SessionResponse['user']> {
    return { data: this.userResponse(user) };
  }

  @Post('email-verification/request')
  @HttpCode(HttpStatus.ACCEPTED)
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  public async requestEmailVerification(
    @CurrentUser() user: AuthenticatedUser,
    @Req() request: AuthenticatedRequest & RequestWithId,
  ): Promise<ApiResponse<{ accepted: true }>> {
    await this.auth.requestEmailVerification(user, getRequestMetadata(request));
    return { data: { accepted: true } };
  }

  @Post('email-verification/confirm')
  @HttpCode(HttpStatus.OK)
  public async confirmEmail(
    @Body() input: ConfirmEmailDto,
    @Req() request: Request & RequestWithId,
  ): Promise<ApiResponse<{ verified: true }>> {
    await this.auth.confirmEmail(input.token, getRequestMetadata(request));
    return { data: { verified: true } };
  }

  @Post('password/forgot')
  @HttpCode(HttpStatus.ACCEPTED)
  public async forgotPassword(
    @Body() input: ForgotPasswordDto,
    @Req() request: Request & RequestWithId,
  ): Promise<ApiResponse<{ accepted: true }>> {
    await this.auth.forgotPassword(input, getRequestMetadata(request));
    return { data: { accepted: true } };
  }

  @Post('password/reset')
  @HttpCode(HttpStatus.OK)
  public async resetPassword(
    @Body() input: ResetPasswordDto,
    @Req() request: Request & RequestWithId,
    @Res({ passthrough: true }) response: Response,
  ): Promise<ApiResponse<{ reset: true }>> {
    await this.auth.resetPassword(input, getRequestMetadata(request));
    this.clearSessionCookies(response);
    return { data: { reset: true } };
  }

  private sessionResponse(
    user: AuthenticatedUser,
    tokens: SessionTokens,
    workspace?: SessionResponse['workspace'],
  ): SessionResponse {
    return {
      user: this.userResponse(user),
      accessToken: tokens.accessToken,
      accessTokenExpiresIn: tokens.accessTokenExpiresIn,
      refreshTokenExpiresAt: tokens.refreshTokenExpiresAt.toISOString(),
      ...(workspace ? { workspace } : {}),
    };
  }

  private userResponse(user: AuthenticatedUser): SessionResponse['user'] {
    return {
      id: user.id,
      email: user.email,
      name: user.name,
      emailVerified: user.emailVerifiedAt !== null,
      emailVerifiedAt: user.emailVerifiedAt?.toISOString() ?? null,
    };
  }

  private setSessionCookies(response: Response, tokens: SessionTokens): void {
    const secure = this.config.get('COOKIE_SECURE', { infer: true });
    response.cookie('hidata_access', tokens.accessToken, {
      httpOnly: true,
      secure,
      sameSite: 'lax',
      path: '/',
      maxAge: tokens.accessTokenExpiresIn * 1_000,
    });
    response.cookie('hidata_refresh', tokens.refreshToken, {
      httpOnly: true,
      secure,
      sameSite: 'strict',
      path: '/api/auth',
      expires: tokens.refreshTokenExpiresAt,
    });
  }

  private clearSessionCookies(response: Response): void {
    const secure = this.config.get('COOKIE_SECURE', { infer: true });
    response.clearCookie('hidata_access', { httpOnly: true, secure, sameSite: 'lax', path: '/' });
    response.clearCookie('hidata_refresh', {
      httpOnly: true,
      secure,
      sameSite: 'strict',
      path: '/api/auth',
    });
  }
}
