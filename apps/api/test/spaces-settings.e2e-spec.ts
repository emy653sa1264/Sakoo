import { createTestApp, TestApp } from './test-app.js';
import { adminLogin, auth, newUser } from './helpers.js';

describe('spaces settings', () => {
  let t: TestApp;
  let admin: string;
  beforeAll(async () => {
    t = await createTestApp();
  });
  afterAll(async () => {
    await t.close();
  });
  beforeEach(async () => {
    await t.reset();
    admin = (await adminLogin(t)).token;
  });

  const get = (token = admin) => t.http().get('/api/v1/admin/settings').set(auth(token));
  const patch = (body: unknown, token = admin) => t.http().patch('/api/v1/admin/settings').set(auth(token)).send(body as object);

  it('returns spaces defaults and competitions off', async () => {
    const r = await get().expect(200);
    expect(r.body.spaces).toEqual({ commissionPercent: 10, commissionBasis: 'final_price', allowCouponStacking: false, holdMinutes: 15, freeCancelHours: 24, ownerConfirmation: false });
    expect(r.body.features).toEqual({ competitions: false });
  });

  it('merges a partial spaces patch', async () => {
    await patch({ spaces: { commissionPercent: 12 } }).expect(200);
    const r = await get().expect(200);
    expect(r.body.spaces).toMatchObject({ commissionPercent: 12, holdMinutes: 15, commissionBasis: 'final_price' });
    await patch({ spaces: { holdMinutes: 30 } }).expect(200);
    expect((await get().expect(200)).body.spaces).toMatchObject({ commissionPercent: 12, holdMinutes: 30 });
  });

  it('rejects invalid spaces values and stores nothing', async () => {
    for (const bad of [{ commissionPercent: 51 }, { holdMinutes: 0 }, { freeCancelHours: -1 }, { bogus: 1 }, { commissionBasis: 'x' }]) {
      expect((await patch({ spaces: bad }).expect(400)).body.code).toBe('VALIDATION_ERROR');
    }
    expect((await get().expect(200)).body.spaces.commissionPercent).toBe(10);
  });

  it('persists the competitions flag', async () => {
    await patch({ features: { competitions: true } }).expect(200);
    expect((await get().expect(200)).body.features.competitions).toBe(true);
    await patch({ features: { x: true } }).expect(400);
  });

  it('is admin only', async () => {
    const user = await newUser(t, '09120000777');
    await get(user).expect(403);
    await patch({ spaces: { commissionPercent: 5 } }, user).expect(403);
    await t.http().get('/api/v1/admin/settings').expect(401);
  });
});
