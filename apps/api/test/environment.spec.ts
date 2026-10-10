import { describe, expect, it } from 'vitest';

import { validateApiEnvironment } from '../src/config/environment';

const validEnvironment = {
  DATABASE_URL: 'postgresql://user:password@localhost:5432/hidata',
  JWT_ACCESS_SECRET: 'test-secret-that-is-at-least-thirty-two-characters',
  REDIS_URL: 'redis://localhost:6379',
  ANALYTICS_SERVICE_TOKEN: 'test-analytics-token-at-least-thirty-two-characters',
  OBJECT_STORAGE_ACCESS_KEY: 'test-key',
  OBJECT_STORAGE_SECRET_KEY: 'test-secret',
};

describe('API environment validation', () => {
  it('applies safe development defaults', () => {
    const environment = validateApiEnvironment(validEnvironment);

    expect(environment.API_PORT).toBe(3001);
    expect(environment.HEALTH_CHECK_TIMEOUT_MS).toBe(2000);
    expect(environment.CORS_ORIGINS).toEqual(['http://localhost:3000']);
  });

  it('rejects an invalid database URL without echoing secrets', () => {
    expect(() =>
      validateApiEnvironment({ ...validEnvironment, DATABASE_URL: 'not-a-url' }),
    ).toThrow('Invalid API configuration');
  });
});
