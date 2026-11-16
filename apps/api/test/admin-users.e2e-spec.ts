import { Types } from 'mongoose';
import { createTestApp, TestApp } from './test-app.js';
import { adminLogin, auth, createUser, login, refreshCookie } from './helpers.js';
import { WalletService } from '../src/wallet/wallet.service.js';

async function grantRole(t: TestApp, userId: Types.ObjectId, role: string, status = 'approved') {
  await t.mongo.collection('users').updateOne({ _id: userId }, { $push: { roles: { role, status } } as never, $set: { activeRole: role } });
}

async function addApplication(t: TestApp, userId: Types.ObjectId, role: string, nationalId: string, status = 'approved') {
  await t.mongo.collection('applications').insertOne({
    userId,
    role,
    status,
    open: status === 'pending',
    trackingCode: `T${Math.floor(Math.random() * 1e8)}`,
    data: { firstName: 'x', lastName: 'y', nationalId },
    searchName: 'x y',
    items: [],
    history: [],
    submittedAt: new Date(),
    createdAt: new Date(),
    updatedAt: new Date(),
  });
}

describe('admin users', () => {
  let t: TestApp;
  let admin: string;
  let aliId: Types.ObjectId;
  let ali: string;
  beforeAll(async () => {
    t = await createTestApp();
  });
  afterAll(async () => {
    await t.close();
  });
  beforeEach(async () => {
    await t.reset();
    admin = (await adminLogin(t)).token;
    const u = await createUser(t, '09120000401');
    aliId = u._id;
    await t.mongo.collection('users').updateOne({ _id: aliId }, { $set: { firstName: 'علی', lastName: 'رضایی' } });
    await grantRole(t, aliId, 'coach');
    await addApplication(t, aliId, 'coach', '0499370899');
    ali = (await login(t, '09120000401')).token;
    const s = await createUser(t, '09120000402');
    await t.mongo.collection('users').updateOne({ _id: s._id }, { $set: { firstName: 'سارا', lastName: 'محمدی' } });
    await grantRole(t, s._id, 'student', 'pending');
  });

  const list = (query = '', token = admin) => t.http().get(`/api/v1/admin/users${query}`).set(auth(token));

  describe('authorization', () => {
    it('only super admins can use the users endpoints', async () => {
      await list('', ali).expect(403);
      await t.http().get(`/api/v1/admin/users/${aliId}`).set(auth(ali)).expect(403);
      await t.http().patch(`/api/v1/admin/users/${aliId}/status`).set(auth(ali)).send({ suspended: true }).expect(403);
      await t.http().get('/api/v1/admin/users').expect(401);
    });
  });

  describe('list', () => {
    it('lists users with paging and never leaks password hashes', async () => {
      const res = await list('?limit=2').expect(200);
      expect(res.body.total).toBe(3);
      expect(res.body.items).toHaveLength(2);
      expect(res.body).toMatchObject({ page: 1, limit: 2 });
      expect(JSON.stringify(res.body)).not.toMatch(/passwordHash|\$argon/);
      const p2 = await list('?limit=2&page=2').expect(200);
      expect(p2.body.items).toHaveLength(1);
    });

    it('searches name, mobile and national id (partial, Persian digits ok)', async () => {
      expect((await list(`?q=${encodeURIComponent('رضا')}`).expect(200)).body.items.map((u: any) => u.mobile)).toEqual(['09120000401']);
      expect((await list(`?q=${encodeURIComponent('۰۰۰۰۴۰۲')}`).expect(200)).body.items.map((u: any) => u.mobile)).toEqual(['09120000402']);
      expect((await list('?q=4993708').expect(200)).body.items.map((u: any) => u.mobile)).toEqual(['09120000401']);
      expect((await list('?q=zzzz').expect(200)).body.total).toBe(0);
    });

    it('filters by role and status', async () => {
      expect((await list('?role=coach').expect(200)).body.items.map((u: any) => u.mobile)).toEqual(['09120000401']);
      expect((await list('?role=student').expect(200)).body.items.map((u: any) => u.mobile)).toEqual(['09120000402']);
      await t.http().patch(`/api/v1/admin/users/${aliId}/status`).set(auth(admin)).send({ suspended: true, reason: 'تخلف' }).expect(200);
      expect((await list('?status=suspended').expect(200)).body.items.map((u: any) => u.mobile)).toEqual(['09120000401']);
      expect((await list('?status=active').expect(200)).body.total).toBe(2);
      await list('?role=hacker').expect(400);
    });
  });

  describe('detail', () => {
    it('returns roles, registrations, wallet balance and recent activity', async () => {
      await t.app.get(WalletService).credit(aliId, 120_000, { kind: 'adjustment', description: 'شارژ آزمایشی', idempotencyKey: 'k1' });
      const res = await t.http().get(`/api/v1/admin/users/${aliId}`).set(auth(admin)).expect(200);
      expect(res.body).toMatchObject({
        id: String(aliId),
        mobile: '09120000401',
        name: 'علی رضایی',
        nationalId: '0499370899',
        suspended: false,
        roles: [{ role: 'coach', status: 'approved' }],
        walletBalance: 120_000,
      });
      expect(res.body.registrations[0]).toMatchObject({ role: 'coach', status: 'approved' });
      expect(res.body.recentTransactions[0]).toMatchObject({ amount: 120_000, kind: 'adjustment' });
      expect(res.body.lastLoginAt).toBeTruthy();
      expect(JSON.stringify(res.body)).not.toMatch(/passwordHash|\$argon/);
    });

    it('404 for unknown or malformed ids', async () => {
      await t.http().get(`/api/v1/admin/users/${new Types.ObjectId()}`).set(auth(admin)).expect(404);
      await t.http().get('/api/v1/admin/users/nope').set(auth(admin)).expect(404);
      await t.http().patch(`/api/v1/admin/users/${new Types.ObjectId()}/status`).set(auth(admin)).send({ suspended: true }).expect(404);
    });
  });

  describe('suspension', () => {
    const suspend = (suspended: boolean, id: unknown = aliId) =>
      t.http().patch(`/api/v1/admin/users/${id}/status`).set(auth(admin)).send({ suspended, reason: 'گزارش تخلف' });

    it('a suspended user cannot use their token, log in, use OTP or refresh', async () => {
      const session = await login(t, '09120000401');
      await t.http().get('/api/v1/auth/me').set(auth(ali)).expect(200);
      const res = await suspend(true).expect(200);
      expect(res.body).toMatchObject({ suspended: true, suspendReason: 'گزارش تخلف' });

      expect((await t.http().get('/api/v1/auth/me').set(auth(ali)).expect(403)).body.code).toBe('ACCOUNT_SUSPENDED');
      const bad = await t.http().post('/api/v1/auth/login').send({ mobile: '09120000401', password: 'Pass@1234' }).expect(403);
      expect(bad.body.code).toBe('ACCOUNT_SUSPENDED');
      // Wrong password still says wrong password (no account-state leak before the password is proven).
      await t.http().post('/api/v1/auth/login').send({ mobile: '09120000401', password: 'Wrong@1234' }).expect(401);
      await t.http().post('/api/v1/auth/refresh').set('Cookie', session.cookie).expect(401);
    });

    it('OTP login is refused for a suspended user', async () => {
      await suspend(true).expect(200);
      await t.http().post('/api/v1/auth/otp/request').send({ mobile: '09120000401', purpose: 'login' }).expect(204);
      const code = (await t.redis.get('dev:last-otp:09120000401'))!;
      const res = await t.http().post('/api/v1/auth/otp/verify').send({ mobile: '09120000401', purpose: 'login', code }).expect(403);
      expect(res.body.code).toBe('ACCOUNT_SUSPENDED');
    });

    it('reactivation lets the user log in again', async () => {
      await suspend(true).expect(200);
      await t.http().post('/api/v1/auth/login').send({ mobile: '09120000401', password: 'Pass@1234' }).expect(403);
      const res = await suspend(false).expect(200);
      expect(res.body.suspended).toBe(false);
      const ok = await t.http().post('/api/v1/auth/login').send({ mobile: '09120000401', password: 'Pass@1234' }).expect(200);
      await t.http().post('/api/v1/auth/refresh').set('Cookie', refreshCookie(ok)).expect(200);
    });

    it('an admin cannot suspend themself or another super admin', async () => {
      const me = await t.http().get('/api/v1/auth/me').set(auth(admin)).expect(200);
      expect((await suspend(true, me.body.id).expect(400)).body.code).toBe('CANNOT_SUSPEND_ADMIN');
      const other = await createUser(t, '09120000409');
      await grantRole(t, other._id, 'super_admin');
      expect((await suspend(true, other._id).expect(400)).body.code).toBe('CANNOT_SUSPEND_ADMIN');
    });

    it('validates the body', async () => {
      await t.http().patch(`/api/v1/admin/users/${aliId}/status`).set(auth(admin)).send({ suspended: 'yes' }).expect(400);
    });
  });
});
