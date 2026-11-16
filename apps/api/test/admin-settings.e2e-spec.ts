import { createTestApp, TestApp } from './test-app.js';
import { adminLogin, auth, coachInput, createUser, login, newUser } from './helpers.js';
import { WalletService } from '../src/wallet/wallet.service.js';

const SHEBA = 'IR062960000000100324200001';

describe('admin settings', () => {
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

  it('is super-admin only', async () => {
    const user = await newUser(t, '09120000501');
    await get(user).expect(403);
    await patch({ platformFeePercent: 5 }, user).expect(403);
    await t.http().get('/api/v1/admin/settings').expect(401);
  });

  it('returns defaults, then saves a partial update', async () => {
    const d = await get().expect(200);
    expect(d.body).toMatchObject({
      platformFeePercent: 0,
      withdrawalMin: 50_000,
      tuitionDueDay: 10,
      supportPhone: '',
      registrationOpen: { coach: true, student: true, parent: true, club_manager: true, legal_entity: true },
    });
    const r = await patch({ platformFeePercent: 7.5, supportPhone: '۰۲۱-۸۸۸۸۷۷۷۷', registrationOpen: { coach: false } }).expect(200);
    expect(r.body).toMatchObject({ platformFeePercent: 7.5, supportPhone: '02188887777', registrationOpen: { coach: false, student: true } });
    expect((await get().expect(200)).body).toMatchObject({ platformFeePercent: 7.5, registrationOpen: { coach: false, parent: true } });
    expect(r.body.updatedAt).toBeTruthy();
  });

  it('validates values', async () => {
    for (const bad of [
      { platformFeePercent: -1 },
      { platformFeePercent: 60 },
      { withdrawalMin: 1000 },
      { tuitionDueDay: 31 },
      { tuitionDueDay: 2.5 },
      { supportPhone: '12ab' },
      { registrationOpen: { coach: 'no' } },
      { registrationOpen: { super_admin: true } },
      { unknown: 1 },
    ]) {
      expect((await patch(bad).expect(400)).body.code).toBe('VALIDATION_ERROR');
    }
  });

  it('the withdrawal minimum is enforced on new requests', async () => {
    const u = await createUser(t, '09120000502');
    const token = (await login(t, '09120000502')).token;
    await t.app.get(WalletService).credit(u._id, 500_000, { kind: 'adjustment', description: 'شارژ', idempotencyKey: 'k' });
    await patch({ withdrawalMin: 100_000 }).expect(200);
    const w = (amount: number) => t.http().post('/api/v1/wallet/withdrawals').set(auth(token)).send({ amount, sheba: SHEBA, accountHolder: 'علی رضایی' });
    const res = await w(60_000).expect(400);
    expect(res.body.code).toBe('VALIDATION_ERROR');
    expect(res.body.message).toContain('۱۰۰٬۰۰۰');
    await w(100_000).expect(201);
  });

  it('a closed registration role refuses new applications', async () => {
    const token = await newUser(t, '09120000503');
    await patch({ registrationOpen: { coach: false } }).expect(200);
    const res = await t.http().post('/api/v1/registrations').set(auth(token)).send(await coachInput(t, token)).expect(403);
    expect(res.body.code).toBe('REGISTRATION_CLOSED');
    await patch({ registrationOpen: { coach: true } }).expect(200);
    await t.http().post('/api/v1/registrations').set(auth(token)).send(await coachInput(t, token)).expect(201);
  });
});
