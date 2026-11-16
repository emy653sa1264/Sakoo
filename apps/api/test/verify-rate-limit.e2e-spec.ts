import { createTestApp, TestApp } from './test-app.js';

describe('GET /verify/:code rate limit (per IP)', () => {
  let t: TestApp;
  beforeAll(async () => { t = await createTestApp(); });
  afterAll(async () => { await t.close(); });
  beforeEach(async () => { await t.reset(); });

  it('allows 30 lookups a minute, then answers 429 TOO_MANY_REQUESTS with Retry-After', async () => {
    for (let i = 0; i < 30; i++) {
      const r = await t.http().get(`/api/v1/verify/SK-180-${String(i).padStart(4, '0')}`);
      expect(r.status).not.toBe(429);
    }
    const r = await t.http().get('/api/v1/verify/SK-180-0031').expect(429);
    expect(r.body.code).toBe('TOO_MANY_REQUESTS');
    expect(Number(r.headers['retry-after'])).toBeGreaterThan(0);
    // the counter expires
    const keys = await t.redis.keys('ratelimit:verify:*');
    expect(keys).toHaveLength(1);
    const ttl = await t.redis.ttl(keys[0]);
    expect(ttl).toBeGreaterThan(0);
    expect(ttl).toBeLessThanOrEqual(60);
  });

  it('a spoofed X-Forwarded-For does not reset the limit', async () => {
    for (let i = 0; i < 30; i++) await t.http().get('/api/v1/verify/SK-180-0001');
    await t.http().get('/api/v1/verify/SK-180-0001').set('X-Forwarded-For', '203.0.113.9').expect(429);
  });
});
