import { describe, expect, it } from 'vitest';
import { createClient } from '../src/index';

const mockFetch = (status: number, body: unknown) => async () =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

describe('health.getHealth', () => {
  it('returns typed data for 200', async () => {
    const c = createClient({ baseUrl: 'http://x', fetch: mockFetch(200, { status: 'ok', mongo: true, redis: true }) });
    const data = await c.health.getHealth();
    expect(data.status).toBe('ok');
    expect(data.mongo).toBe(true);
  });

  it('returns the body as data (not a throw) for 503', async () => {
    const c = createClient({ baseUrl: 'http://x', fetch: mockFetch(503, { status: 'degraded', mongo: false, redis: true }) });
    const data = await c.health.getHealth();
    expect(data.status).toBe('degraded');
    expect(data.mongo).toBe(false);
  });
});
