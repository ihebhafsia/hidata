import { describe, expect, it, vi } from 'vitest';

import { SecurityMiddleware } from '../src/common/security.middleware';

function response() {
  const result = {
    statusCode: 200,
    payload: undefined as unknown,
    headers: new Map<string, unknown>(),
    setHeader: vi.fn((name: string, value: unknown) => result.headers.set(name, value)),
    status: vi.fn((value: number) => {
      result.statusCode = value;
      return result;
    }),
    json: vi.fn((value: unknown) => {
      result.payload = value;
      return result;
    }),
  };
  return result;
}

function middleware(count: number) {
  const values: Record<string, unknown> = {
    CORS_ORIGINS: ['https://app.example.com'],
    RATE_LIMIT_WINDOW_SECONDS: 60,
    RATE_LIMIT_MAX_REQUESTS: 2,
    AUTH_RATE_LIMIT_MAX_REQUESTS: 1,
  };
  return new SecurityMiddleware(
    { get: (key: string) => values[key] } as never,
    { incrementWithExpiry: vi.fn().mockResolvedValue(count) } as never,
  );
}

describe('security middleware', () => {
  it('rejects unsafe requests from foreign browser origins', async () => {
    const output = response();
    const next = vi.fn();
    await middleware(1).use(
      {
        method: 'POST',
        path: '/api/workspaces',
        requestId: 'request-1',
        ip: '127.0.0.1',
        socket: {},
        get: () => 'https://evil.example',
      } as never,
      output as never,
      next,
    );
    expect(output.statusCode).toBe(403);
    expect(next).not.toHaveBeenCalled();
  });

  it('returns a structured 429 and retry information', async () => {
    const output = response();
    const next = vi.fn();
    await middleware(2).use(
      {
        method: 'POST',
        path: '/api/auth/login',
        requestId: 'request-2',
        ip: '127.0.0.1',
        socket: {},
        get: () => 'https://app.example.com',
      } as never,
      output as never,
      next,
    );
    expect(output.statusCode).toBe(429);
    expect(output.payload).toMatchObject({
      error: { code: 'RATE_LIMITED', request_id: 'request-2' },
    });
    expect(output.headers.get('Retry-After')).toBe(60);
  });
});
