import { createTestApp, TestApp } from './test-app.js';
import { createUser } from './helpers.js';

const M = '09124567890';

describe('otp', () => {
  let t: TestApp;
  beforeAll(async () => { t = await createTestApp(); });
  afterAll(async () => { await t.close(); });
  beforeEach(async () => { await t.reset(); });

  const request = (purpose: 'signup' | 'login', mobile = M) =>
    t.http().post('/api/v1/auth/otp/request').send({ mobile, purpose });
  const verify = (code: string, purpose: 'signup' | 'login', mobile = M) =>
    t.http().post('/api/v1/auth/otp/verify').send({ mobile, code, purpose });
  const devCode = async (mobile = M) => (await t.redis.get(`dev:last-otp:${mobile}`))!;

  it('signup: request → verify → register', async () => {
    await request('signup', '۰۹۱۲۴۵۶۷۸۹۰').expect(204);
    const code = await devCode();
    expect(code).toMatch(/^[0-9]{6}$/);
    const v = await verify(code, 'signup').expect(200);
    expect(v.body.signupToken).toBeTruthy();
    const r = await t.http().post('/api/v1/auth/register').send({ signupToken: v.body.signupToken, password: 'Pass@1234' }).expect(201);
    expect(r.body.user.mobile).toBe(M);
    expect(r.body.accessToken).toBeTruthy();
  });

  it('register without a valid signup token → 401', async () => {
    const r = await t.http().post('/api/v1/auth/register').send({ signupToken: 'nope', password: 'Pass@1234' }).expect(401);
    expect(r.body.code).toBe('INVALID_SIGNUP_TOKEN');
  });

  it('signup for an existing mobile: request looks normal, verify reports MOBILE_TAKEN', async () => {
    await createUser(t, M);
    await request('signup').expect(204);
    const r = await verify(await devCode(), 'signup').expect(409);
    expect(r.body.code).toBe('MOBILE_TAKEN');
  });

  it('parallel wrong guesses cannot exceed 5 attempts', async () => {
    await request('signup').expect(204);
    const code = await devCode();
    const wrong = code === '000000' ? '111111' : '000000';
    const results = await Promise.all(Array.from({ length: 12 }, () => verify(wrong, 'signup')));
    expect(results.filter((r) => r.body.code === 'OTP_INVALID').length).toBeLessThanOrEqual(5);
    const r = await verify(code, 'signup').expect(429);
    expect(r.body.code).toBe('OTP_LOCKED');
  });

  it('second request within 60s → 429 OTP_COOLDOWN', async () => {
    await request('signup').expect(204);
    const r = await request('signup').expect(429);
    expect(r.body.code).toBe('OTP_COOLDOWN');
  });

  it('5 wrong codes lock the code even for the right one', async () => {
    await request('signup').expect(204);
    const code = await devCode();
    const wrong = code === '000000' ? '111111' : '000000';
    for (let i = 0; i < 5; i++) {
      const r = await verify(wrong, 'signup').expect(400);
      expect(r.body.code).toBe('OTP_INVALID');
    }
    const r = await verify(code, 'signup').expect(429);
    expect(r.body.code).toBe('OTP_LOCKED');
  });

  it('OTP login returns tokens', async () => {
    await createUser(t, M);
    await request('login').expect(204);
    const r = await verify(await devCode(), 'login').expect(200);
    expect(r.body.accessToken).toBeTruthy();
    expect(r.body.user.mobile).toBe(M);
  });

  it('OTP login for unknown mobile → 204 but no code sent', async () => {
    await request('login', '09129999999').expect(204);
    expect(await t.redis.get('dev:last-otp:09129999999')).toBeNull();
  });
});
