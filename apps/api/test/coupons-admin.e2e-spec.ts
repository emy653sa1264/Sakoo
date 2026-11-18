import { createTestApp, TestApp } from './test-app.js';
import { adminLogin, auth, createUser, newUser } from './helpers.js';
import { CouponsJob } from '../src/coupons/coupons.job.js';

const DAY = 86_400_000;
const iso = (offsetMs: number) => new Date(Date.now() + offsetMs).toISOString();

describe('coupons: admin API', () => {
  let t: TestApp;
  let admin: string;
  let user: string;
  beforeAll(async () => { t = await createTestApp(); });
  afterAll(async () => { await t.close(); });
  beforeEach(async () => {
    await t.reset();
    admin = (await adminLogin(t)).token;
    user = await newUser(t, '09121000001');
  });

  const body = (over: Record<string, unknown> = {}) => ({
    campaignName: 'تخفیف پاییزه', code: 'AUTUMN-10', discountType: 'percentage', discountValue: 10,
    startAt: iso(-DAY), expiresAt: iso(30 * DAY), totalUsageLimit: 50, ...over,
  });
  const create = (over: Record<string, unknown> = {}, token = admin) => t.http().post('/api/v1/admin/coupons').set(auth(token)).send(body(over));
  const audit = async (action: string) =>
    (await t.http().get('/api/v1/admin/audit-logs?entity=coupon&limit=200').set(auth(admin)).expect(200)).body.filter((r: { action: string }) => r.action === action);

  it('creates a coupon with a normalized code and defaults', async () => {
    const r = await create({ code: ' autumn-۱۰ ' }).expect(201);
    expect(r.body).toMatchObject({ code: 'AUTUMN-10', status: 'active', usedCount: 0, perCustomerLimit: 1, eligibleCustomerIds: [], totalUsageLimit: 50 });
    expect((await audit('coupon.create')).length).toBe(1);
  });

  it('rejects duplicate codes (case/digit-insensitive) with 409 and invalid input with 400', async () => {
    await create().expect(201);
    await create({ code: 'autumn-10' }).expect(409);
    await create({ code: 'AB' }).expect(400);
    await create({ discountValue: 101 }).expect(400);
    await create({ expiresAt: iso(-2 * DAY) }).expect(400);
  });

  it('non-admin and anonymous get 403/401 on every admin route', async () => {
    const c = (await create().expect(201)).body;
    const routes: [string, string][] = [
      ['post', '/admin/coupons'], ['post', '/admin/coupons/bulk'], ['get', '/admin/coupons'], ['get', `/admin/coupons/${c.id}`],
      ['patch', `/admin/coupons/${c.id}`], ['post', `/admin/coupons/${c.id}/pause`], ['post', `/admin/coupons/${c.id}/activate`],
      ['get', `/admin/coupons/${c.id}/stats`], ['get', '/admin/coupons/generate-code'],
    ];
    for (const [m, p] of routes) {
      await (t.http() as any)[m](`/api/v1${p}`).set(auth(user)).send({}).expect(403);
      await (t.http() as any)[m](`/api/v1${p}`).send({}).expect(401);
    }
  });

  it('generate-code returns an XXXX-XXXX code from the safe alphabet', async () => {
    const r = await t.http().get('/api/v1/admin/coupons/generate-code').set(auth(admin)).expect(200);
    expect(r.body.code).toMatch(/^[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{4}-[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{4}$/);
  });

  it('bulk: 500 unique codes, 501 -> 400, prefix normalized and capped', async () => {
    const { code: _c, ...b } = body();
    const r = await t.http().post('/api/v1/admin/coupons/bulk').set(auth(admin)).send({ ...b, count: 500, prefix: ' ab۱ ' }).expect(201);
    expect(r.body.count).toBe(500);
    expect(new Set(r.body.codes).size).toBe(500);
    expect(r.body.codes.every((c: string) => /^AB1-[A-Z2-9]{4}-[A-Z2-9]{4}$/.test(c))).toBe(true);
    expect(await t.mongo.collection('coupons').countDocuments({})).toBe(500);
    expect((await audit('coupon.bulk_create')).length).toBe(1);
    await t.http().post('/api/v1/admin/coupons/bulk').set(auth(admin)).send({ ...b, count: 501 }).expect(400);
    await t.http().post('/api/v1/admin/coupons/bulk').set(auth(admin)).send({ ...b, count: 3, prefix: 'ABCDEFGHI' }).expect(400);
    const noPrefix = await t.http().post('/api/v1/admin/coupons/bulk').set(auth(admin)).send({ ...b, count: 3 }).expect(201);
    expect(noPrefix.body.codes.every((c: string) => /^[A-Z2-9]{4}-[A-Z2-9]{4}$/.test(c))).toBe(true);
  }, 60_000);

  it('eligible customers may be given as mobiles or ids; unknown ones are listed in a 400', async () => {
    const u2 = await createUser(t, '09121000002');
    const r = await create({ eligibleCustomerIds: ['۰۹۱۲۱۰۰۰۰۰۱', String(u2._id)] }).expect(201);
    const ids = (await t.http().get('/api/v1/auth/me').set(auth(user)).expect(200)).body.id as string;
    expect([...r.body.eligibleCustomerIds].sort()).toEqual([ids, String(u2._id)].sort());
    const bad = await create({ code: 'OTHER-1', eligibleCustomerIds: ['09129999999'] }).expect(400);
    expect(bad.body.message).toContain('09129999999');
  });

  it('list filters by status and q and paginates', async () => {
    await create().expect(201);
    const b = (await create({ code: 'SUMMER-5', campaignName: 'تابستان' }).expect(201)).body;
    await t.http().post(`/api/v1/admin/coupons/${b.id}/pause`).set(auth(admin)).expect(200);
    const all = await t.http().get('/api/v1/admin/coupons').set(auth(admin)).expect(200);
    expect(all.body).toMatchObject({ total: 2, page: 1 });
    expect((await t.http().get('/api/v1/admin/coupons?status=paused').set(auth(admin))).body.items.map((c: { code: string }) => c.code)).toEqual(['SUMMER-5']);
    expect((await t.http().get('/api/v1/admin/coupons?q=autumn').set(auth(admin))).body.total).toBe(1);
    expect((await t.http().get('/api/v1/admin/coupons?q=تابستان').set(auth(admin))).body.total).toBe(1);
    await t.http().get('/api/v1/admin/coupons/000000000000000000000000').set(auth(admin)).expect(404);
  });

  it('pause/activate are audited; activating an expired coupon is refused', async () => {
    const c = (await create().expect(201)).body;
    expect((await t.http().post(`/api/v1/admin/coupons/${c.id}/pause`).set(auth(admin)).expect(200)).body.status).toBe('paused');
    expect((await t.http().post(`/api/v1/admin/coupons/${c.id}/activate`).set(auth(admin)).expect(200)).body.status).toBe('active');
    expect((await audit('coupon.pause')).length).toBe(1);
    expect((await audit('coupon.activate')).length).toBe(1);
    await t.mongo.collection('coupons').updateOne({}, { $set: { expiresAt: new Date(Date.now() - 1000) } });
    await t.http().post(`/api/v1/admin/coupons/${c.id}/activate`).set(auth(admin)).expect(400);
  });

  it('edit keeps usedCount and past redemptions; lowering the limit below usedCount -> 400; the code is immutable', async () => {
    const c = (await create({ totalUsageLimit: 10 }).expect(201)).body;
    await t.mongo.collection('coupons').updateOne({}, { $set: { usedCount: 4 } });
    await t.mongo.collection('coupon_redemptions').insertOne({ couponId: c.id, bookingId: 'b1', customerId: 'u1' });
    const patch = (b: object) => t.http().patch(`/api/v1/admin/coupons/${c.id}`).set(auth(admin)).send(b);
    await patch({ totalUsageLimit: 3 }).expect(400);
    const ok = await patch({ totalUsageLimit: 4, campaignName: 'کمپین جدید', code: 'HACKED-1' }).expect(200);
    expect(ok.body).toMatchObject({ totalUsageLimit: 4, campaignName: 'کمپین جدید', usedCount: 4, code: 'AUTUMN-10', perCustomerLimit: 1 });
    expect(await t.mongo.collection('coupon_redemptions').countDocuments({})).toBe(1);
    await patch({ expiresAt: iso(-5 * DAY) }).expect(400);
    await patch({}).expect(400);
    const a = await audit('coupon.update');
    expect(a.length).toBe(1);
    expect(a[0].changes.campaignName).toEqual({ before: 'تخفیف پاییزه', after: 'کمپین جدید' });
  });

  it('stats: usedCount, remaining, empty redemptions and zero revenue impact before checkout exists', async () => {
    const c = (await create({ totalUsageLimit: 10 }).expect(201)).body;
    const s = await t.http().get(`/api/v1/admin/coupons/${c.id}/stats`).set(auth(admin)).expect(200);
    expect(s.body).toEqual({ usedCount: 0, remaining: 10, redemptions: [], revenueImpact: 0 });
    const unl = (await create({ code: 'FREE-1', totalUsageLimit: null }).expect(201)).body;
    expect((await t.http().get(`/api/v1/admin/coupons/${unl.id}/stats`).set(auth(admin))).body.remaining).toBeNull();
  });

  it('the expiry job flips active coupons past expiresAt to expired (and only those)', async () => {
    const a = (await create().expect(201)).body;
    const b = (await create({ code: 'LATER-1' }).expect(201)).body;
    const p = (await create({ code: 'PAUSED-1' }).expect(201)).body;
    await t.http().post(`/api/v1/admin/coupons/${p.id}/pause`).set(auth(admin)).expect(200);
    await t.mongo.collection('coupons').updateMany({ code: { $in: ['AUTUMN-10', 'PAUSED-1'] } }, { $set: { expiresAt: new Date(Date.now() - 1000) } });
    expect(t.app.get(CouponsJob).isScheduled()).toBe(false);
    expect(await t.app.get(CouponsJob).run()).toBe(1);
    expect((await t.http().get(`/api/v1/admin/coupons/${a.id}`).set(auth(admin))).body.status).toBe('expired');
    expect((await t.http().get(`/api/v1/admin/coupons/${b.id}`).set(auth(admin))).body.status).toBe('active');
    expect((await t.http().get(`/api/v1/admin/coupons/${p.id}`).set(auth(admin))).body.status).toBe('paused');
    expect(await t.app.get(CouponsJob).run()).toBe(0);
  });
});
