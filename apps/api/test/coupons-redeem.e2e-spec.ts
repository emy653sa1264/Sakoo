import { Types } from 'mongoose';
import { createTestApp, TestApp } from './test-app.js';
import { adminLogin, auth, createUser, login, newUser } from './helpers.js';
import { approvedUser, clubManagerInput, makeClub, spaceBody } from './space-helpers.js';
import { CouponsService } from '../src/coupons/coupons.service.js';

const DAY = 86_400_000;
const iso = (offsetMs: number) => new Date(Date.now() + offsetMs).toISOString();
const oid = () => new Types.ObjectId().toHexString();

describe('coupons: resolve, atomic redeem, release', () => {
  let t: TestApp;
  let admin: string;
  let svc: CouponsService;
  beforeAll(async () => { t = await createTestApp(); svc = t.app.get(CouponsService); });
  afterAll(async () => { await t.close(); });
  beforeEach(async () => {
    await t.reset();
    admin = (await adminLogin(t)).token;
  });

  const mk = async (over: Record<string, unknown> = {}) =>
    (await t.http().post('/api/v1/admin/coupons').set(auth(admin)).send({
      campaignName: 'تست', code: 'TEST-10', discountType: 'percentage', discountValue: 10,
      startAt: iso(-DAY), expiresAt: iso(30 * DAY), totalUsageLimit: null, ...over,
    }).expect(201)).body as { id: string; code: string };
  const customer = async (mobile: string) => ({ _id: (await createUser(t, mobile))._id as Types.ObjectId });
  const ctx = (over: Record<string, unknown> = {}) => ({ service: 'space_booking' as const, spaceId: 'sp1', sportId: 'taekwondo', originalPrice: 300000, ...over });
  const state = async (id: string) => ({
    used: (await t.mongo.collection('coupons').findOne({ _id: new Types.ObjectId(id) }))!.usedCount as number,
    live: await t.mongo.collection('coupon_redemptions').countDocuments({ couponId: new Types.ObjectId(id), releasedAt: null }),
  });

  describe('concurrency', () => {
    it('20 parallel redemptions with totalUsageLimit 5 -> exactly 5 succeed', async () => {
      const c = await mk({ totalUsageLimit: 5 });
      const users = await Promise.all(Array.from({ length: 20 }, (_, i) => customer(`0912200${String(i).padStart(4, '0')}`)));
      const res = await Promise.allSettled(users.map((u, i) => svc.redeem(u, c.id, `booking-${i}`)));
      const ok = res.filter((r) => r.status === 'fulfilled').length;
      expect(ok).toBe(5);
      for (const r of res) if (r.status === 'rejected') expect(r.reason).toMatchObject({ code: 'COUPON_EXHAUSTED', status: 409 });
      expect(await state(c.id)).toEqual({ used: 5, live: 5 });
      const usage = await t.mongo.collection('coupon_usages').aggregate([{ $group: { _id: null, n: { $sum: '$count' } } }]).toArray();
      expect(usage[0]!.n).toBe(5);
    });

    it('10 parallel redemptions by one customer with perCustomerLimit 1 -> exactly 1 succeeds', async () => {
      const c = await mk({ perCustomerLimit: 1 });
      const u = await customer('09122100001');
      const res = await Promise.allSettled(Array.from({ length: 10 }, (_, i) => svc.redeem(u, c.id, `booking-${i}`)));
      expect(res.filter((r) => r.status === 'fulfilled').length).toBe(1);
      for (const r of res) if (r.status === 'rejected') expect(r.reason).toMatchObject({ code: 'COUPON_EXHAUSTED', status: 409 });
      expect(await state(c.id)).toEqual({ used: 1, live: 1 });
      expect((await t.mongo.collection('coupon_usages').findOne({}))!.count).toBe(1);
    });

    it('10 parallel redemptions by one customer with perCustomerLimit 3 -> exactly 3', async () => {
      const c = await mk({ perCustomerLimit: 3 });
      const u = await customer('09122100002');
      const res = await Promise.allSettled(Array.from({ length: 10 }, (_, i) => svc.redeem(u, c.id, `b-${i}`)));
      expect(res.filter((r) => r.status === 'fulfilled').length).toBe(3);
      expect(await state(c.id)).toEqual({ used: 3, live: 3 });
    });

    it('a failed total-limit claim does not consume the customer allowance', async () => {
      const c = await mk({ totalUsageLimit: 1, perCustomerLimit: 2 });
      const a = await customer('09122100003');
      const b = await customer('09122100004');
      await svc.redeem(a, c.id, 'x1');
      await expect(svc.redeem(b, c.id, 'x2')).rejects.toMatchObject({ code: 'COUPON_EXHAUSTED' });
      expect((await t.mongo.collection('coupon_usages').findOne({ customerId: b._id }))?.count ?? 0).toBe(0);
    });
  });

  describe('redeem / release', () => {
    it('redeeming twice with the same bookingId counts once (also in parallel)', async () => {
      const c = await mk({ perCustomerLimit: 5 });
      const u = await customer('09122100005');
      await svc.redeem(u, c.id, 'same');
      await svc.redeem(u, c.id, 'same');
      await Promise.all([svc.redeem(u, c.id, 'same'), svc.redeem(u, c.id, 'same')]);
      expect(await state(c.id)).toEqual({ used: 1, live: 1 });
    });

    it('release restores the count exactly once and frees the allowance; unknown booking is a no-op', async () => {
      const c = await mk({ totalUsageLimit: 1, perCustomerLimit: 1 });
      const u = await customer('09122100006');
      await svc.redeem(u, c.id, 'b1');
      await expect(svc.redeem(u, c.id, 'b2')).rejects.toMatchObject({ code: 'COUPON_EXHAUSTED' });
      await Promise.all([svc.release('b1'), svc.release('b1')]);
      await svc.release('b1');
      await svc.release('no-such-booking');
      expect(await state(c.id)).toEqual({ used: 0, live: 0 });
      expect((await t.mongo.collection('coupon_usages').findOne({}))!.count).toBe(0);
      await svc.redeem(u, c.id, 'b3');
      expect(await state(c.id)).toEqual({ used: 1, live: 1 });
    });

    it('redeem refuses paused, expired, not-started and unknown coupons with 409', async () => {
      const u = await customer('09122100007');
      const paused = await mk({ code: 'PAUSED-1' });
      await t.http().post(`/api/v1/admin/coupons/${paused.id}/pause`).set(auth(admin)).expect(200);
      const future = await mk({ code: 'FUTURE-1', startAt: iso(DAY), expiresAt: iso(2 * DAY) });
      const gone = await mk({ code: 'GONE-1' });
      await t.mongo.collection('coupons').updateOne({ _id: new Types.ObjectId(gone.id) }, { $set: { expiresAt: new Date(Date.now() - 1000) } });
      for (const id of [paused.id, future.id, gone.id, oid(), 'not-an-id']) {
        await expect(svc.redeem(u, id, `bk-${id}`)).rejects.toMatchObject({ code: 'COUPON_EXHAUSTED', status: 409 });
      }
      expect(await t.mongo.collection('coupon_redemptions').countDocuments({})).toBe(0);
    });
  });

  describe('resolve reasons', () => {
    it('accepts lowercase, spaced and Persian-digit input of a valid code', async () => {
      const u = await customer('09122100010');
      const c = await mk({ code: 'SAVE-20', discountType: 'fixed_amount', discountValue: 20000, maximumDiscountAmount: 15000 });
      for (const raw of ['SAVE-20', 'save-20', '  save - 20 ', 'SAVE-۲۰']) {
        expect(await svc.resolve(u, raw, ctx())).toEqual({ ok: true, couponId: c.id, discountType: 'fixed_amount', discountValue: 20000, maximumDiscountAmount: 15000 });
      }
      expect(await state(c.id)).toEqual({ used: 0, live: 0 });
    });

    it('each rule is rejected with the right reason', async () => {
      const u = await customer('09122100011');
      const other = await customer('09122100012');
      await mk({ code: 'PAUSED-1' });
      await mk({ code: 'FUTURE-1', startAt: iso(DAY), expiresAt: iso(2 * DAY) });
      await mk({ code: 'JUSTGONE', startAt: iso(-2 * DAY), expiresAt: iso(-1000) });
      await mk({ code: 'FLAGGED', startAt: iso(-2 * DAY), expiresAt: iso(DAY) });
      await mk({ code: 'FORME-1', eligibleCustomerIds: [String(other._id)] });
      await mk({ code: 'FULL-1', totalUsageLimit: 1 });
      await mk({ code: 'ONCE-1', perCustomerLimit: 1 });
      await mk({ code: 'MIN-1', minimumBookingAmount: 500000 });
      await mk({ code: 'SPORT-1', applicableSportIds: ['judo'] });
      await mk({ code: 'SPACE-1', applicableSpaceIds: ['other-space'] });
      await t.mongo.collection('coupons').updateOne({ code: 'PAUSED-1' }, { $set: { status: 'paused' } });
      await t.mongo.collection('coupons').updateOne({ code: 'FLAGGED' }, { $set: { status: 'expired' } });
      await svc.redeem(other, (await t.mongo.collection('coupons').findOne({ code: 'FULL-1' }))!._id.toString(), 'bf');
      await svc.redeem(u, (await t.mongo.collection('coupons').findOne({ code: 'ONCE-1' }))!._id.toString(), 'bo');
      const reason = async (code: string, c = ctx()) => {
        const r = await svc.resolve(u, code, c);
        if (r.ok) return 'ok';
        expect(r.message).toMatch(/[؀-ۿ]/);
        return r.reason;
      };
      expect(await reason('NOPE-1')).toBe('not_found');
      expect(await reason('PAUSED-1')).toBe('inactive');
      expect(await reason('FUTURE-1')).toBe('not_started');
      expect(await reason('JUSTGONE')).toBe('expired');
      expect(await reason('FLAGGED')).toBe('expired');
      expect(await reason('FORME-1')).toBe('not_eligible');
      expect(await reason('FULL-1')).toBe('usage_limit');
      expect(await reason('ONCE-1')).toBe('customer_limit');
      expect(await reason('MIN-1')).toBe('min_amount');
      expect(await reason('MIN-1', ctx({ originalPrice: 500000 }))).toBe('ok');
      expect(await reason('SPORT-1')).toBe('not_applicable');
      expect(await reason('SPORT-1', ctx({ sportId: 'judo' }))).toBe('ok');
      expect(await reason('SPACE-1')).toBe('not_applicable');
      expect(await reason('SPACE-1', ctx({ spaceId: 'other-space' }))).toBe('ok');
      expect(await reason('FORME-1', ctx())).toBe('not_eligible');
      expect(await svc.resolve(other, 'FORME-1', ctx())).toMatchObject({ ok: true });
    });

    it('validation order: first failure wins (usage_limit before min_amount)', async () => {
      const u = await customer('09122100013');
      const other = await customer('09122100014');
      const c = await mk({ code: 'ORDER-1', totalUsageLimit: 1, minimumBookingAmount: 900000 });
      await svc.redeem(other, c.id, 'bo');
      expect(await svc.resolve(u, 'ORDER-1', ctx())).toMatchObject({ ok: false, reason: 'usage_limit' });
    });
  });

  describe('POST /coupons/check', () => {
    let owner: string;
    let spaceId: string;
    let buyer: string;
    beforeEach(async () => {
      owner = (await approvedUser(t, admin, '09121000001', clubManagerInput(t))).token;
      await makeClub(t, owner);
      spaceId = (await t.http().post('/api/v1/spaces/mine').set(auth(owner)).send(await spaceBody(t, owner)).expect(201)).body.id;
      await t.http().post(`/api/v1/admin/spaces/${spaceId}/approve`).set(auth(admin)).expect(200);
      buyer = await newUser(t, '09123000001');
    });
    const check = (token: string | null, body: object) => {
      const r = t.http().post('/api/v1/coupons/check');
      return (token ? r.set(auth(token)) : r).send(body);
    };

    it('requires sign-in', async () => {
      await mk();
      await check(null, { code: 'TEST-10', spaceId, originalPrice: 300000 }).expect(401);
    });

    it('returns ok / reasons without side effects, using the space sport', async () => {
      const c = await mk({ code: 'JUDO-1', applicableSportIds: ['judo'] });
      await mk({ code: 'TKD-1', applicableSportIds: ['taekwondo'] });
      const bad = await check(buyer, { code: 'judo-1', spaceId, originalPrice: 300000 }).expect(200);
      expect(bad.body).toMatchObject({ ok: false, reason: 'not_applicable' });
      const good = await check(buyer, { code: 'tkd-1', spaceId, originalPrice: 300000 }).expect(200);
      expect(good.body).toMatchObject({ ok: true, discountType: 'percentage', discountValue: 10 });
      const none = await check(buyer, { code: 'ZZZZ-1', spaceId, originalPrice: 300000 }).expect(200);
      expect(none.body).toMatchObject({ ok: false, reason: 'not_found' });
      expect(await state(c.id)).toEqual({ used: 0, live: 0 });
      expect(await t.mongo.collection('coupon_usages').countDocuments({})).toBe(0);
    });

    it('unknown space -> 404, bad body -> 400', async () => {
      await check(buyer, { code: 'TEST-10', spaceId: oid(), originalPrice: 300000 }).expect(404);
      await check(buyer, { code: '', spaceId, originalPrice: 300000 }).expect(400);
      await check(buyer, { code: 'X', spaceId, originalPrice: -5 }).expect(400);
    });

    it('is rate-limited per user (429 after 20 checks a minute) and does not leak to other users', async () => {
      for (let i = 0; i < 20; i++) await check(buyer, { code: `GUESS-${i}`, spaceId, originalPrice: 1000 }).expect(200);
      await check(buyer, { code: 'GUESS-X', spaceId, originalPrice: 1000 }).expect(429);
      await login(t, '09123000001');
      const other = await newUser(t, '09123000002');
      await check(other, { code: 'GUESS-Y', spaceId, originalPrice: 1000 }).expect(200);
    });
  });
});
