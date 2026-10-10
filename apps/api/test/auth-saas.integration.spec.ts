import { createHash } from 'node:crypto';

import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request, { type Response, type SuperAgentTest } from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import type { DatabaseService } from '../src/infrastructure/database.service';

const databaseUrl =
  process.env.DATABASE_URL ??
  'postgresql://hidata:hidata_local@localhost:5432/hidata?schema=public';

let app: INestApplication;
let database: DatabaseService;
let aliceAgent: SuperAgentTest;
let bobAgent: SuperAgentTest;
let charlieAgent: SuperAgentTest;
let aliceWorkspaceId: string;
let aliceUserId: string;
let bobUserId: string;

function cookie(response: Response, name: string): string {
  const values = response.headers['set-cookie'];
  const cookies = Array.isArray(values) ? values : values ? [values] : [];
  const value = cookies.find((item) => item.startsWith(`${name}=`))?.split(';')[0];
  if (!value) throw new Error(`Missing ${name} cookie`);
  return value;
}

function rawCookieValue(value: string): string {
  return decodeURIComponent(value.slice(value.indexOf('=') + 1));
}

async function clearDatabase(): Promise<void> {
  await database.auditLog.deleteMany();
  await database.workspaceInvitation.deleteMany();
  await database.project.deleteMany();
  await database.workspaceMember.deleteMany();
  await database.workspace.deleteMany();
  await database.emailVerificationToken.deleteMany();
  await database.passwordResetToken.deleteMany();
  await database.refreshToken.deleteMany();
  await database.user.deleteMany();
}

beforeAll(async () => {
  Object.assign(process.env, {
    NODE_ENV: 'test',
    DATABASE_URL: databaseUrl,
    REDIS_URL: process.env.REDIS_URL ?? 'redis://localhost:6379',
    RATE_LIMIT_MAX_REQUESTS: '10000',
    AUTH_RATE_LIMIT_MAX_REQUESTS: '1000',
    JWT_ACCESS_SECRET: 'integration-only-secret-at-least-thirty-two-characters',
    JWT_ISSUER: 'hidata-api',
    JWT_AUDIENCE: 'hidata-web',
    COOKIE_SECURE: 'false',
    CORS_ORIGINS: 'http://localhost:3000',
    ANALYTICS_SERVICE_TOKEN: 'integration-analytics-token-at-least-thirty-two-characters',
    OBJECT_STORAGE_ACCESS_KEY: 'integration-key',
    OBJECT_STORAGE_SECRET_KEY: 'integration-secret',
  });
  const [{ AppModule }, { configureHttpApplication }, { DatabaseService }] = await Promise.all([
    import('../src/app.module'),
    import('../src/common/http-application'),
    import('../src/infrastructure/database.service'),
  ]);
  const module = await Test.createTestingModule({ imports: [AppModule] }).compile();
  app = module.createNestApplication();
  configureHttpApplication(app);
  await app.init();
  database = app.get(DatabaseService);
  await clearDatabase();
  aliceAgent = request.agent(app.getHttpServer()) as unknown as SuperAgentTest;
  bobAgent = request.agent(app.getHttpServer()) as unknown as SuperAgentTest;
  charlieAgent = request.agent(app.getHttpServer()) as unknown as SuperAgentTest;
});

afterAll(async () => {
  if (database) await clearDatabase();
  if (app) await app.close();
});

describe('authentication and SaaS tenant boundaries', () => {
  it('registers a user, hashes secrets, and creates an owner workspace', async () => {
    const response = await aliceAgent.post('/api/auth/register').send({
      name: 'Alice Analyst',
      email: 'ALICE@EXAMPLE.COM',
      password: 'correct horse battery staple',
    });

    expect(response.status).toBe(201);
    expect(response.body.data.user).toMatchObject({
      email: 'alice@example.com',
      name: 'Alice Analyst',
      emailVerified: false,
    });
    expect(response.body.data.workspace.role).toBe('OWNER');
    expect(response.body.data.accessToken).toEqual(expect.any(String));
    aliceWorkspaceId = response.body.data.workspace.id as string;
    aliceUserId = response.body.data.user.id as string;

    const user = await database.user.findUniqueOrThrow({ where: { id: aliceUserId } });
    expect(user.passwordHash).not.toContain('correct horse battery staple');
    expect(user.passwordHash).toMatch(/^\$argon2id\$/);

    const refreshCookie = cookie(response, 'hidata_refresh');
    const rawRefresh = rawCookieValue(refreshCookie);
    const persisted = await database.refreshToken.findFirstOrThrow({
      where: { userId: aliceUserId },
    });
    expect(persisted.tokenHash).toBe(createHash('sha256').update(rawRefresh).digest('hex'));
    expect(persisted.tokenHash).not.toBe(rawRefresh);

    const me = await aliceAgent.get('/api/auth/me');
    expect(me.status).toBe(200);
    expect(me.body.data.id).toBe(aliceUserId);
  });

  it('rejects invalid credentials with a structured response', async () => {
    const response = await request(app.getHttpServer()).post('/api/auth/login').send({
      email: 'alice@example.com',
      password: 'this is not the correct password',
    });
    expect(response.status).toBe(401);
    expect(response.body.error).toMatchObject({
      code: 'INVALID_CREDENTIALS',
      message: 'Email or password is incorrect.',
    });
    expect(response.body.error.request_id).toEqual(expect.any(String));
  });

  it('rotates refresh tokens and revokes the family when an old token is replayed', async () => {
    const login = await request(app.getHttpServer()).post('/api/auth/login').send({
      email: 'alice@example.com',
      password: 'correct horse battery staple',
    });
    const oldRefresh = cookie(login, 'hidata_refresh');

    const rotated = await request(app.getHttpServer())
      .post('/api/auth/refresh')
      .set('Cookie', oldRefresh)
      .send({});
    expect(rotated.status).toBe(200);
    const newRefresh = cookie(rotated, 'hidata_refresh');
    expect(newRefresh).not.toBe(oldRefresh);

    const replay = await request(app.getHttpServer())
      .post('/api/auth/refresh')
      .set('Cookie', oldRefresh)
      .send({});
    expect(replay.status).toBe(401);
    expect(replay.body.error.code).toBe('REFRESH_TOKEN_REUSED');

    const familyRevoked = await request(app.getHttpServer())
      .post('/api/auth/refresh')
      .set('Cookie', newRefresh)
      .send({});
    expect(familyRevoked.status).toBe(401);
  });

  it('rejects an expired refresh token', async () => {
    const login = await request(app.getHttpServer()).post('/api/auth/login').send({
      email: 'alice@example.com',
      password: 'correct horse battery staple',
    });
    const refreshCookie = cookie(login, 'hidata_refresh');
    const tokenHash = createHash('sha256').update(rawCookieValue(refreshCookie)).digest('hex');
    await database.refreshToken.update({
      where: { tokenHash },
      data: { expiresAt: new Date(Date.now() - 1_000) },
    });

    const response = await request(app.getHttpServer())
      .post('/api/auth/refresh')
      .set('Cookie', refreshCookie)
      .send({});
    expect(response.status).toBe(401);
    expect(response.body.error.code).toBe('INVALID_REFRESH_TOKEN');
  });

  it('creates workspaces and projects for authorized members', async () => {
    const workspace = await aliceAgent.post('/api/workspaces').send({ name: 'Revenue Team' });
    expect(workspace.status).toBe(201);
    expect(workspace.body.data.role).toBe('OWNER');

    const project = await aliceAgent
      .post(`/api/workspaces/${aliceWorkspaceId}/projects`)
      .send({ name: 'Quarterly Revenue', description: 'Trusted revenue analysis' });
    expect(project.status).toBe(201);
    expect(project.body.data).toMatchObject({
      workspaceId: aliceWorkspaceId,
      name: 'Quarterly Revenue',
    });

    const list = await aliceAgent.get(`/api/workspaces/${aliceWorkspaceId}/projects`);
    expect(list.status).toBe(200);
    expect(list.body.data).toHaveLength(1);
    expect(list.body.meta).toMatchObject({ hasNextPage: false, limit: 50 });
  });

  it('hides cross-workspace resources and enforces project permissions', async () => {
    const registration = await bobAgent.post('/api/auth/register').send({
      name: 'Bob Viewer',
      email: 'bob@example.com',
      password: 'another secure password value',
    });
    expect(registration.status).toBe(201);
    bobUserId = registration.body.data.user.id as string;

    const isolated = await bobAgent.get(`/api/workspaces/${aliceWorkspaceId}/projects`);
    expect(isolated.status).toBe(404);
    expect(isolated.body.error.code).toBe('WORKSPACE_NOT_FOUND');

    await database.workspaceMember.create({
      data: { workspaceId: aliceWorkspaceId, userId: bobUserId, role: 'VIEWER' },
    });
    const readable = await bobAgent.get(`/api/workspaces/${aliceWorkspaceId}/projects`);
    expect(readable.status).toBe(200);

    const forbidden = await bobAgent
      .post(`/api/workspaces/${aliceWorkspaceId}/projects`)
      .send({ name: 'Viewer should not create' });
    expect(forbidden.status).toBe(403);
    expect(forbidden.body.error.code).toBe('INSUFFICIENT_WORKSPACE_ROLE');
  });

  it('invites collaborators, hashes invitation tokens, governs roles, and isolates every protected surface', async () => {
    const registration = await charlieAgent.post('/api/auth/register').send({
      name: 'Charlie Analyst',
      email: 'charlie@example.com',
      password: 'charlie secure password value',
    });
    expect(registration.status).toBe(201);

    const foreignPaths = [
      `/api/workspaces/${aliceWorkspaceId}/projects`,
      `/api/workspaces/${aliceWorkspaceId}/team`,
      `/api/workspaces/${aliceWorkspaceId}/audit-logs`,
    ];
    for (const path of foreignPaths) {
      const response = await charlieAgent.get(path);
      expect(response.status).toBe(404);
      expect(response.body.error.code).toBe('WORKSPACE_NOT_FOUND');
    }

    const invitation = await aliceAgent
      .post(`/api/workspaces/${aliceWorkspaceId}/invitations`)
      .send({ email: 'charlie@example.com', role: 'ANALYST' });
    expect(invitation.status).toBe(201);
    const token = invitation.body.data.token as string;
    const persisted = await database.workspaceInvitation.findUniqueOrThrow({
      where: { id: invitation.body.data.id as string },
    });
    expect(persisted.tokenHash).toBe(createHash('sha256').update(token).digest('hex'));
    expect(persisted.tokenHash).not.toBe(token);

    const accepted = await charlieAgent.post('/api/invitations/accept').send({ token });
    expect(accepted.status).toBe(201);
    expect(accepted.body.data.role).toBe('ANALYST');
    const replay = await charlieAgent.post('/api/invitations/accept').send({ token });
    expect(replay.status).toBe(400);

    const team = await aliceAgent.get(`/api/workspaces/${aliceWorkspaceId}/team`);
    expect(team.status).toBe(200);
    expect(team.body.data.permissionMatrix.resources.reports.write).toEqual([
      'OWNER',
      'ADMIN',
      'ANALYST',
    ]);
    const bob = team.body.data.members.find(
      (member: { user: { id: string } }) => member.user.id === bobUserId,
    );
    const roleChanged = await aliceAgent
      .patch(`/api/workspaces/${aliceWorkspaceId}/members/${bob.id}`)
      .send({ role: 'ANALYST' });
    expect(roleChanged.status).toBe(200);
    const removed = await aliceAgent.delete(
      `/api/workspaces/${aliceWorkspaceId}/members/${bob.id}`,
    );
    expect(removed.status).toBe(200);
    expect((await bobAgent.get(`/api/workspaces/${aliceWorkspaceId}/projects`)).status).toBe(404);

    const audit = await aliceAgent.get(`/api/workspaces/${aliceWorkspaceId}/audit-logs`);
    expect(audit.status).toBe(200);
    const actions = new Set(audit.body.data.items.map((entry: { action: string }) => entry.action));
    expect(actions.has('member.invited')).toBe(true);
    expect(actions.has('member.invitation_accepted')).toBe(true);
    expect(actions.has('member.role_changed')).toBe(true);
    expect(actions.has('member.removed')).toBe(true);
    expect((await charlieAgent.get(`/api/workspaces/${aliceWorkspaceId}/audit-logs`)).status).toBe(
      403,
    );
  });

  it('uses single-use hashed verification and password-reset tokens', async () => {
    const verificationToken = 'verification-token-value-with-enough-random-looking-bytes';
    await database.emailVerificationToken.create({
      data: {
        userId: aliceUserId,
        tokenHash: createHash('sha256').update(verificationToken).digest('hex'),
        expiresAt: new Date(Date.now() + 60_000),
      },
    });
    const verified = await request(app.getHttpServer())
      .post('/api/auth/email-verification/confirm')
      .send({ token: verificationToken });
    expect(verified.status).toBe(200);
    expect(
      (await database.user.findUniqueOrThrow({ where: { id: aliceUserId } })).emailVerifiedAt,
    ).not.toBeNull();

    const forgotUnknown = await request(app.getHttpServer())
      .post('/api/auth/password/forgot')
      .send({ email: 'unknown@example.com' });
    expect(forgotUnknown.status).toBe(202);

    const resetToken = 'password-reset-token-value-with-enough-random-looking-bytes';
    await database.passwordResetToken.create({
      data: {
        userId: aliceUserId,
        tokenHash: createHash('sha256').update(resetToken).digest('hex'),
        expiresAt: new Date(Date.now() + 60_000),
      },
    });
    const reset = await request(app.getHttpServer()).post('/api/auth/password/reset').send({
      token: resetToken,
      password: 'a newly rotated secure password',
    });
    expect(reset.status).toBe(200);

    const replay = await request(app.getHttpServer()).post('/api/auth/password/reset').send({
      token: resetToken,
      password: 'another secure password value',
    });
    expect(replay.status).toBe(400);

    const oldPassword = await request(app.getHttpServer()).post('/api/auth/login').send({
      email: 'alice@example.com',
      password: 'correct horse battery staple',
    });
    expect(oldPassword.status).toBe(401);
    const newPassword = await request(app.getHttpServer()).post('/api/auth/login').send({
      email: 'alice@example.com',
      password: 'a newly rotated secure password',
    });
    expect(newPassword.status).toBe(200);
  });

  it('logs security-relevant actions and clears the session on logout', async () => {
    const actions = await database.auditLog.findMany({
      where: {
        action: {
          in: ['auth.registered', 'auth.login.failed', 'project.created', 'access.denied'],
        },
      },
      select: { action: true },
    });
    expect(new Set(actions.map((entry) => entry.action))).toEqual(
      new Set(['auth.registered', 'auth.login.failed', 'project.created', 'access.denied']),
    );

    const logout = await aliceAgent.post('/api/auth/logout').send({});
    expect(logout.status).toBe(200);
    const me = await aliceAgent.get('/api/auth/me');
    expect(me.status).toBe(401);
  });
});
