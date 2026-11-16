import { createTestApp, TestApp } from './test-app.js';
import { createUser, login, adminLogin, refreshCookie } from './helpers.js';

describe('auth', () => {
  let t: TestApp;
  beforeAll(async () => { t = await createTestApp(); });
  afterAll(async () => { await t.close(); });
  beforeEach(async () => { await t.reset(); });

  it('rejects wrong password with INVALID_CREDENTIALS', async () => {
    await createUser(t, '09124567890');
    const res = await t.http().post('/api/v1/auth/login').send({ mobile: '09124567890', password: 'wrong-pass' }).expect(401);
    expect(res.body.code).toBe('INVALID_CREDENTIALS');
  });

  it('unknown mobile gives the same 401', async () => {
    const res = await t.http().post('/api/v1/auth/login').send({ mobile: '09129999999', password: 'whatever1' }).expect(401);
    expect(res.body.code).toBe('INVALID_CREDENTIALS');
  });

  it('accepts Persian digits in mobile at login', async () => {
    await createUser(t, '09124567890');
    const { body } = await login(t, '۰۹۱۲۴۵۶۷۸۹۰');
    expect(body.user.mobile).toBe('09124567890');
    expect(body.accessToken).toBeTruthy();
  });

  it('/auth/me requires a token and returns the user', async () => {
    await t.http().get('/api/v1/auth/me').expect(401);
    await createUser(t, '09124567890');
    const { token } = await login(t, '09124567890');
    const me = await t.http().get('/api/v1/auth/me').set('Authorization', `Bearer ${token}`).expect(200);
    expect(me.body).toMatchObject({ mobile: '09124567890', roles: [] });
  });

  it('rotates refresh tokens and rejects the old one', async () => {
    await createUser(t, '09124567890');
    const { cookie } = await login(t, '09124567890');
    const r1 = await t.http().post('/api/v1/auth/refresh').set('Cookie', cookie).expect(200);
    expect(r1.body.accessToken).toBeTruthy();
    const cookie2 = refreshCookie(r1);
    expect(cookie2).not.toBe(cookie);
    await t.http().post('/api/v1/auth/refresh').set('Cookie', cookie).expect(401);
    // reuse of the old token revoked the whole family
    await t.http().post('/api/v1/auth/refresh').set('Cookie', cookie2).expect(401);
  });

  it('logout revokes the refresh token', async () => {
    await createUser(t, '09124567890');
    const { cookie } = await login(t, '09124567890');
    await t.http().post('/api/v1/auth/logout').set('Cookie', cookie).expect(204);
    await t.http().post('/api/v1/auth/refresh').set('Cookie', cookie).expect(401);
  });

  it('role guard: super_admin only route', async () => {
    await createUser(t, '09124567890');
    const user = await login(t, '09124567890');
    await t.http().get('/api/v1/admin/ping').set('Authorization', `Bearer ${user.token}`).expect(403);
    const admin = await adminLogin(t);
    await t.http().get('/api/v1/admin/ping').set('Authorization', `Bearer ${admin.token}`).expect(200);
  });

  it('locks password login after 10 failures for a mobile', async () => {
    await createUser(t, '09124567890');
    for (let i = 0; i < 10; i++) {
      await t.http().post('/api/v1/auth/login').send({ mobile: '09124567890', password: 'wrong-pass' }).expect(401);
    }
    const res = await t.http().post('/api/v1/auth/login').send({ mobile: '09124567890', password: 'Pass@1234' }).expect(429);
    expect(res.body.code).toBe('LOGIN_LOCKED');
  });

  it('parallel wrong passwords cannot exceed the lockout limit', async () => {
    await createUser(t, '09124567890');
    const results = await Promise.all(Array.from({ length: 16 }, () =>
      t.http().post('/api/v1/auth/login').send({ mobile: '09124567890', password: 'wrong-pass' })));
    expect(results.filter((r) => r.status === 401).length).toBeLessThanOrEqual(10);
  });

  it('further attempts do not extend an existing lock window', async () => {
    await createUser(t, '09124567890');
    await t.http().post('/api/v1/auth/login').send({ mobile: '09124567890', password: 'wrong-pass' }).expect(401);
    await t.redis.expire('login:fail:09124567890', 5);
    await t.http().post('/api/v1/auth/login').send({ mobile: '09124567890', password: 'wrong-pass' }).expect(401);
    expect(await t.redis.ttl('login:fail:09124567890')).toBeLessThanOrEqual(5);
  });

  it('a successful login clears the failure counter', async () => {
    await createUser(t, '09124567890');
    for (let i = 0; i < 9; i++) {
      await t.http().post('/api/v1/auth/login').send({ mobile: '09124567890', password: 'wrong-pass' }).expect(401);
    }
    await login(t, '09124567890');
    await t.http().post('/api/v1/auth/login').send({ mobile: '09124567890', password: 'wrong-pass' }).expect(401);
    await login(t, '09124567890');
  });

  it('active-role only switches to an approved role', async () => {
    await createUser(t, '09124567890');
    const { token } = await login(t, '09124567890');
    const res = await t.http().post('/api/v1/auth/active-role').set('Authorization', `Bearer ${token}`).send({ role: 'coach' }).expect(403);
    expect(res.body.code).toBe('ROLE_NOT_APPROVED');
  });
});
