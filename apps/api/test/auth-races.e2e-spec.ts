import { createTestApp, TestApp } from './test-app.js';

const M = '09124567891';

describe('phase-1 deferred minors: OTP hourly counter and register race', () => {
  let t: TestApp;
  beforeAll(async () => { t = await createTestApp(); });
  afterAll(async () => { await t.close(); });
  beforeEach(async () => { await t.reset(); });

  const request = () => t.http().post('/api/v1/auth/otp/request').send({ mobile: M, purpose: 'signup' });

  it('the hourly OTP counter always carries a TTL (a counter orphaned by a crash heals instead of locking forever)', async () => {
    await t.redis.set(`otp:hr:${M}`, '2'); // INCR happened, EXPIRE never did
    await request().expect(204);
    expect(await t.redis.get(`otp:hr:${M}`)).toBe('3');
    const ttl = await t.redis.ttl(`otp:hr:${M}`);
    expect(ttl).toBeGreaterThan(3500);
    expect(ttl).toBeLessThanOrEqual(3600);
  });

  it('the hourly limit still applies (5 per hour)', async () => {
    for (let i = 0; i < 5; i++) {
      await t.redis.del(`otp:cd:${M}`);
      await request().expect(204);
    }
    await t.redis.del(`otp:cd:${M}`);
    expect((await request().expect(429)).body.code).toBe('OTP_RATE_LIMIT');
  });

  it('concurrent registers with one signupToken: one 201, the rest 409 MOBILE_TAKEN (never 500)', async () => {
    await request().expect(204);
    const code = (await t.redis.get(`dev:last-otp:${M}`))!;
    const { signupToken } = (await t.http().post('/api/v1/auth/otp/verify').send({ mobile: M, code, purpose: 'signup' }).expect(200)).body;
    const rs = await Promise.all(
      Array.from({ length: 6 }, () => t.http().post('/api/v1/auth/register').send({ signupToken, password: 'Pass@1234' })),
    );
    const statuses = rs.map((r) => r.status).sort();
    expect(statuses).toEqual([201, 409, 409, 409, 409, 409]);
    for (const r of rs.filter((x) => x.status === 409)) expect(r.body.code).toBe('MOBILE_TAKEN');
    expect(await t.mongo.collection('users').countDocuments({ mobile: M })).toBe(1);
  });
});
