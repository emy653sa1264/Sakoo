import { Types } from 'mongoose';
import { createTestApp, TestApp } from './test-app.js';
import { adminLogin, auth, createUser, login } from './helpers.js';
import { approvedUser, clubManagerInput, makeClub, spaceBody } from './space-helpers.js';
import { WalletService } from '../src/wallet/wallet.service.js';
import { BookingsExpiryJob } from '../src/bookings/bookings.expiry.job.js';
import { addDays, tehranDate, weekdayOf } from '../src/training/tehran.js';

const nextSaturday = () => {
  let d = addDays(tehranDate(), 7);
  while (weekdayOf(d) !== 0) d = addDays(d, 1);
  return d;
};
const ALL_WEEK = [0, 1, 2, 3, 4, 5, 6].map((day) => ({ day, start: '08:00', end: '20:00' }));
const DAY = 86_400_000;
const iso = (ms: number) => new Date(Date.now() + ms).toISOString();
const oid = (s: string) => new Types.ObjectId(s);

describe('coupons at booking checkout', () => {
  let t: TestApp;
  let admin: string;
  let manager: string;
  let spaceId: string;
  let sat: string;
  let alice: { token: string; id: string };
  let bob: { token: string; id: string };
  beforeAll(async () => { t = await createTestApp(); });
  afterAll(async () => { await t.close(); });
  beforeEach(async () => {
    await t.reset();
    sat = nextSaturday();
    admin = (await adminLogin(t)).token;
    manager = (await approvedUser(t, admin, '09121000001', clubManagerInput(t))).token;
    await makeClub(t, manager);
    const r = await t.http().post('/api/v1/spaces/mine').set(auth(manager)).send(await spaceBody(t, manager, { schedule: ALL_WEEK })).expect(201);
    await t.http().post(`/api/v1/admin/spaces/${r.body.id}/approve`).set(auth(admin)).expect(200);
    spaceId = r.body.id;
    alice = await customer('09121800001', 5_000_000);
    bob = await customer('09121800002', 5_000_000);
  });

  async function customer(mobile: string, funds: number) {
    const u = await createUser(t, mobile);
    const token = (await login(t, mobile)).token;
    if (funds) await t.app.get(WalletService).credit(u.id, funds, { kind: 'adjustment', description: 'شارژ', idempotencyKey: `fund:${u.id}` });
    return { token, id: u.id as string };
  }
  const balance = (id: string) => t.app.get(WalletService).balance(id);
  const coupon = async (over: Record<string, unknown> = {}) =>
    (await t.http().post('/api/v1/admin/coupons').set(auth(admin)).send({
      campaignName: 'تست', code: 'SAVE-10', discountType: 'percentage', discountValue: 10,
      startAt: iso(-DAY), expiresAt: iso(30 * DAY), totalUsageLimit: null, ...over,
    }).expect(201)).body as { id: string; code: string };
  const row = async (id: string) => (await t.mongo.collection('coupons').findOne({ _id: oid(id) }))!;
  const book = (token: string, over: Record<string, unknown> = {}) =>
    t.http().post('/api/v1/bookings').set(auth(token)).send({ spaceId, date: sat, start: '18:00', units: 1, payWith: 'wallet', ...over });
  const quote = (token: string, over: Record<string, unknown> = {}) =>
    t.http().post('/api/v1/bookings/quote').set(auth(token)).send({ spaceId, date: sat, start: '18:00', units: 1, ...over });
  const slots = () => t.mongo.collection('booking_slots').countDocuments({});
  const bookings = () => t.mongo.collection('bookings').countDocuments({});

  it('quote with a valid code shows the coupon discount and id', async () => {
    const c = await coupon();
    const r = await quote(alice.token, { couponCode: 'save-10' }).expect(201);
    expect(r.body).toMatchObject({ couponId: c.id, breakdown: { originalPrice: 300000, couponDiscount: 30000, finalPayable: 270000, couponApplied: true } });
  });

  it('a booking with a valid coupon pays the discounted amount and the stats list the redemption', async () => {
    const c = await coupon({ totalUsageLimit: 10 });
    const before = await balance(alice.id);
    const r = await book(alice.token, { couponCode: ' save-10 ' }).expect(201);
    expect(r.body.price).toMatchObject({ originalPrice: 300000, couponDiscount: 30000, finalPayable: 270000 });
    expect(before - (await balance(alice.id))).toBe(270000);
    expect((await row(c.id)).usedCount).toBe(1);
    const stored = await t.mongo.collection('bookings').findOne({ _id: oid(r.body.id) });
    expect(String(stored!.couponId)).toBe(c.id);
    const s = await t.http().get(`/api/v1/admin/coupons/${c.id}/stats`).set(auth(admin)).expect(200);
    expect(s.body).toMatchObject({ usedCount: 1, remaining: 9, revenueImpact: 30000 });
    expect(s.body.redemptions).toEqual([expect.objectContaining({ bookingId: r.body.id, customerId: alice.id, discount: 30000 })]);
  });

  it('a second booking over the per-customer limit fails clearly and leaves no hold', async () => {
    const c = await coupon({ perCustomerLimit: 1 });
    await book(alice.token, { couponCode: 'SAVE-10' }).expect(201);
    const funds = await balance(alice.id);
    const r = await book(alice.token, { couponCode: 'SAVE-10', start: '10:00' }).expect(409);
    expect(r.body.code).toBe('COUPON_CUSTOMER_LIMIT');
    expect(r.body.message).toMatch(/[؀-ۿ]/);
    expect(await slots()).toBe(1);
    expect(await bookings()).toBe(1);
    expect(await balance(alice.id)).toBe(funds);
    expect((await row(c.id)).usedCount).toBe(1);
  });

  it('an unknown code is a 409 and leaves no hold', async () => {
    const r = await book(alice.token, { couponCode: 'NOPE-1' }).expect(409);
    expect(r.body.code).toBe('COUPON_NOT_FOUND');
    expect(await slots()).toBe(0);
    expect(await bookings()).toBe(0);
  });

  it('two customers racing for the last use: one booking, one 409 COUPON_EXHAUSTED, one hold', async () => {
    const c = await coupon({ totalUsageLimit: 1 });
    const res = await Promise.all([
      book(alice.token, { couponCode: 'SAVE-10', start: '10:00' }),
      book(bob.token, { couponCode: 'SAVE-10', start: '12:00' }),
    ]);
    const codes = res.map((r) => r.status).sort();
    expect(codes).toEqual([201, 409]);
    expect(res.find((r) => r.status === 409)!.body.code).toMatch(/^COUPON_(EXHAUSTED|USAGE_LIMIT)$/);
    expect(await bookings()).toBe(1);
    expect(await slots()).toBe(1);
    expect((await row(c.id)).usedCount).toBe(1);
  });

  it('cancelling an unpaid held booking restores the usage; so does hold expiry', async () => {
    const c = await coupon({ totalUsageLimit: 5 });
    const h = await book(alice.token, { couponCode: 'SAVE-10', payWith: 'gateway' }).expect(201);
    expect(h.body.booking.status).toBe('pending');
    expect((await row(c.id)).usedCount).toBe(1);
    await t.http().post(`/api/v1/bookings/${h.body.booking.id}/cancel`).set(auth(alice.token)).send({}).expect(200);
    expect((await row(c.id)).usedCount).toBe(0);
    expect((await t.mongo.collection('coupon_usages').findOne({ couponId: oid(c.id) }))!.count).toBe(0);

    const h2 = await book(alice.token, { couponCode: 'SAVE-10', payWith: 'gateway' }).expect(201);
    expect((await row(c.id)).usedCount).toBe(1);
    await t.mongo.collection('bookings').updateOne({ _id: oid(h2.body.booking.id) }, { $set: { holdExpiresAt: new Date(Date.now() - 60_000) } });
    expect((await t.app.get(BookingsExpiryJob).run()).holdsReleased).toBe(1);
    expect((await row(c.id)).usedCount).toBe(0);
    // Released exactly once: running again changes nothing.
    await t.app.get(BookingsExpiryJob).run();
    expect((await row(c.id)).usedCount).toBe(0);
  });

  it('a failed first payment (insufficient wallet) releases the coupon and leaves no hold', async () => {
    const c = await coupon();
    const poor = await customer('09121800003', 0);
    expect((await book(poor.token, { couponCode: 'SAVE-10' })).status).toBeGreaterThanOrEqual(400);
    expect((await row(c.id)).usedCount).toBe(0);
    expect(await slots()).toBe(0);
    expect(await bookings()).toBe(0);
  });

  it('a paid booking that is cancelled and refunded keeps the coupon used', async () => {
    const c = await coupon();
    const b = await book(alice.token, { couponCode: 'SAVE-10' }).expect(201);
    const cancelled = await t.http().post(`/api/v1/bookings/${b.body.id}/cancel`).set(auth(alice.token)).send({}).expect(200);
    expect(cancelled.body.refundAmount).toBe(270000);
    expect((await row(c.id)).usedCount).toBe(1);
  });

  it('a 100% coupon makes a free booking: no wallet debit, no gateway, no refund credit on cancel', async () => {
    const c = await coupon({ code: 'FREE-100', discountType: 'fixed_amount', discountValue: 300000 });
    const before = await balance(alice.id);
    const r = await book(alice.token, { couponCode: 'FREE-100' }).expect(201);
    expect(r.body.price).toMatchObject({ finalPayable: 0, couponDiscount: 300000 });
    expect(r.body).toMatchObject({ paymentStatus: 'paid', status: 'confirmed' });
    expect(await balance(alice.id)).toBe(before);
    expect(await t.mongo.collection('wallet_entries').countDocuments({ 'ref.id': r.body.id })).toBe(0);
    // Also when the customer picked the gateway: settled without redirect.
    const g = await book(bob.token, { couponCode: 'FREE-100', payWith: 'gateway', start: '10:00' }).expect(201);
    expect(g.body.paymentStatus).toBe('paid');
    expect(await t.mongo.collection('payments').countDocuments({ refId: g.body.id })).toBe(0);
    await t.http().post(`/api/v1/bookings/${r.body.id}/cancel`).set(auth(alice.token)).send({}).expect(200);
    expect(await balance(alice.id)).toBe(before);
    expect((await row(c.id)).usedCount).toBe(2);
  });

  it('when the club offer is better and stacking is off, the coupon is not applied or redeemed', async () => {
    const c = await coupon();
    await t.http().post('/api/v1/offers/mine').set(auth(manager)).send({ spaceId, date: sat, start: '18:00', units: 1, discountPercent: 30, expiresAt: iso(DAY) }).expect(201);
    const q = await quote(alice.token, { couponCode: 'SAVE-10' }).expect(201);
    expect(q.body.couponId).toBeUndefined();
    expect(q.body.breakdown).toMatchObject({ couponApplied: false, couponSkippedReason: 'stacking_disabled', finalPayable: 210000 });
    const r = await book(alice.token, { couponCode: 'SAVE-10' }).expect(201);
    expect(r.body.price.finalPayable).toBe(210000);
    expect((await row(c.id)).usedCount).toBe(0);
  });
});
