import type { Request } from 'express';
export type WorkspaceRole = 'OWNER' | 'ADMIN' | 'ANALYST' | 'VIEWER';

export interface AuthenticatedUser {
  id: string;
  email: string;
  name: string;
  emailVerifiedAt: Date | null;
}

export interface AccessTokenPayload {
  sub: string;
  email: string;
  type: 'access';
  jti: string;
}

export interface WorkspaceMembershipContext {
  id: string;
  workspaceId: string;
  role: WorkspaceRole;
}

export interface AuthenticatedRequest extends Request {
  cookies: Record<string, string>;
  user: AuthenticatedUser;
  workspaceMembership?: WorkspaceMembershipContext;
}

export interface RequestMetadata {
  ipAddress: string | null;
  requestId: string | null;
  userAgent: string | null;
}

export interface SessionTokens {
  accessToken: string;
  accessTokenExpiresIn: number;
  refreshToken: string;
  refreshTokenExpiresAt: Date;
}
