import { describe, expect, it } from 'vitest';

import { GET } from './route';

describe('GET /health', () => {
  it('returns liveness without checking dependencies', async () => {
    const response = GET(
      new Request('http://localhost/health', {
        headers: { 'x-request-id': 'web-health-test' },
      }),
    );

    expect(response.status).toBe(200);
    expect(response.headers.get('cache-control')).toBe('no-store');
    expect(response.headers.get('x-request-id')).toBe('web-health-test');
    await expect(response.json()).resolves.toEqual({
      status: 'healthy',
      service: 'hidata-web',
      version: '0.1.0',
    });
  });
});
