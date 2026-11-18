import { Types } from 'mongoose';
import { createTestApp, TestApp } from './test-app.js';
import { adminLogin, auth, createUser, login } from './helpers.js';
import { approvedUser, clubManagerInput, makeClub, spaceBody } from './space-helpers.js';
import { WalletService } from '../src/wallet/wallet.service.js';
import { BookingsExpiryJob } from '../src/bookings/bookings.expiry.job.js';
import { PricingService } from '../src/pricing/pricing.service.js';
import { addDays, tehranDate, weekdayOf } from '../src/training/tehran.js';

const nextSaturday = () => {
  let d = addDays(tehranDate(), 7);
  while (weekdayOf(d) !== 0) d = addDays(d, 1);
  return d;
};
const ALL_WEEK = [0, 1, 2, 3, 4, 5, 6].map((day) => ({ day, start: '08:00', end: '20:00' }));
const inHours = (h: number) => new Date(Date.now() + h * 3600_000).toISOString();

describe('pricing and offers in bookings', () => {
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
    alice = await customer('09121800001');
    bob = await customer('09121800002');
  });

  async function customer(mobile: string) {
    const u = await createUser(t, mobile);
    const token = (await login(t, mobile)).token;
    await t.app.get(WalletService).credit(u.id, 5_000_000, { kind: 'adjustment', description: 'شارژ', idempotencyKey: `fund:${u.id}` });
    return { token, id: u.id as string };
  }
  const balance = (id: string) => t.app.get(WalletService).balance(id);
  const offer = async (over: Record<string, unknown> = {}) =>
    (await t.http().post('/api/v1/offers/mine').set(auth(manager)).send({ spaceId, date: sat, start: '18:00', units: 1, discountPercent: 30, expiresAt: inHours(24), ...over }).expect(201)).body;
  const offerRow = (id: string) => t.mongo.collection('space_offers').findOne({ _id: new Types.ObjectId(id) });
  const book = (token: string, over: Record<string, unknown> = {}) =>
    t.http().post('/api/v1/bookings').set(auth(token)).send({ spaceId, date: sat, start: '18:00', units: 1, payWith: 'wallet', ...over });
  const quote = (token: string, over: Record<string, unknown> = {}) =>
    t.http().post('/api/v1/bookings/quote').set(auth(token)).send({ spaceId, date: sat, start: '18:00', units: 1, ...over });
  const publicOffers = async () => (await t.http().get('/api/v1/offers').expect(200)).body.items as { id: string }[];

  it('quote: base price without an offer', async () => {
    const r = await quote(alice.token).expect(201);
    expect(r.body.breakdown).toMatchObject({ originalPrice: 300000, clubDiscount: 0, couponDiscount: 0, totalDiscount: 0, finalPayable: 300000 });
    expect(r.body.offerId).toBeUndefined();
  });

  it('quote: the active offer for the exact slot range is applied; other ranges are not', async () => {
    const o = await offer();
    const r = await quote(alice.token).expect(201);
    expect(r.body).toMatchObject({ offerId: o.id, breakdown: { originalPrice: 300000, clubDiscount: 90000, totalDiscount: 90000, finalPayable: 210000 } });
    expect((await quote(alice.token, { start: '19:00' }).expect(201)).body.breakdown.finalPayable).toBe(300000);
    expect((await quote(alice.token, { units: 2 }).expect(201)).body.breakdown.finalPayable).toBe(600000);
  });

  it('quote needs a signed-in user, a published space and valid input', async () => {
    await t.http().post('/api/v1/bookings/quote').send({ spaceId, date: sat, start: '18:00' }).expect(401);
    await quote(alice.token, { spaceId: '000000000000000000000000' }).expect(404);
    await quote(alice.token, { units: 9 }).expect(400);
  });

  it('a coupon code is ignored when no coupon resolver is registered', async () => {
    const r = await quote(alice.token, { couponCode: 'WELCOME' }).expect(201);
    expect(r.body.breakdown).toMatchObject({ couponDiscount: 0, finalPayable: 300000 });
    expect(r.body.couponId).toBeUndefined();
  });

  it('uses a registered coupon resolver and the stacking setting', async () => {
    const pricing = t.app.get(PricingService) as unknown as { couponResolver?: unknown };
    pricing.couponResolver = { resolve: async () => ({ couponId: 'c1', type: 'percentage', value: 20, maxDiscount: 50000 }) };
    try {
      await offer();
      const off = await quote(alice.token, { couponCode: 'X' }).expect(201);
      expect(off.body.couponId).toBeUndefined();
      expect(off.body).toMatchObject({ breakdown: { clubDiscount: 90000, couponDiscount: 0, finalPayable: 210000, couponApplied: false, couponSkippedReason: 'stacking_disabled' } });
      await t.http().patch('/api/v1/admin/settings').set(auth(admin)).send({ spaces: { allowCouponStacking: true } }).expect(200);
      const on = await quote(alice.token, { couponCode: 'X' }).expect(201);
      expect(on.body).toMatchObject({ couponId: 'c1', breakdown: { clubDiscount: 90000, couponDiscount: 42000, totalDiscount: 132000, finalPayable: 168000, couponApplied: true } });
    } finally {
      pricing.couponResolver = undefined;
    }
  });

  it('booking an offer slot charges the offer price, stores the breakdown, marks the offer booked and hides it', async () => {
    const o = await offer();
    expect((await publicOffers()).map((x) => x.id)).toEqual([o.id]);
    const r = await book(alice.token).expect(201);
    expect(r.body.price).toMatchObject({ originalPrice: 300000, clubDiscount: 90000, couponDiscount: 0, totalDiscount: 90000, finalPayable: 210000 });
    expect(await balance(alice.id)).toBe(4_790_000);
    expect((await offerRow(o.id))!.status).toBe('booked');
    expect(await publicOffers()).toEqual([]);
    const stored = await t.mongo.collection('bookings').findOne({ _id: new Types.ObjectId(r.body.id) });
    expect(String(stored!.offerId)).toBe(o.id);
    await book(bob.token).expect(409);
  });

  it('the client cannot send a price', async () => {
    await offer();
    const r = await book(alice.token, { price: 1, finalPayable: 1, clubDiscount: 999999, originalPrice: 1 }).expect(201);
    expect(r.body.price.finalPayable).toBe(210000);
    expect(await balance(alice.id)).toBe(4_790_000);
  });

  it('booking without an offer charges the base price', async () => {
    const r = await book(alice.token, { start: '10:00', units: 2 }).expect(201);
    expect(r.body.price).toMatchObject({ originalPrice: 600000, totalDiscount: 0, finalPayable: 600000 });
  });

  it('historical bookings keep their stored breakdown when the offer or base price changes', async () => {
    const o = await offer();
    const b = (await book(alice.token).expect(201)).body;
    await t.mongo.collection('space_offers').updateOne({ _id: new Types.ObjectId(o.id) }, { $set: { discountPercent: 90, finalPrice: 30000 } });
    await t.http().patch(`/api/v1/spaces/mine/${spaceId}`).set(auth(manager)).send({ basePrice: 500000 }).expect(200);
    const got = await t.http().get(`/api/v1/bookings/${b.id}`).set(auth(alice.token)).expect(200);
    expect(got.body.price).toMatchObject({ originalPrice: 300000, clubDiscount: 90000, finalPayable: 210000 });
  });

  it('an expired hold returns the offer to the public list; an expired offer is not restored', async () => {
    const o = await offer();
    const held = await book(alice.token, { payWith: 'gateway' }).expect(201);
    expect(held.body.booking.price.finalPayable).toBe(210000);
    expect((await offerRow(o.id))!.status).toBe('booked');
    expect(await publicOffers()).toEqual([]);
    await t.app.get(BookingsExpiryJob).run(new Date(Date.now() + 20 * 60_000));
    expect((await offerRow(o.id))!.status).toBe('active');
    expect((await publicOffers()).map((x) => x.id)).toEqual([o.id]);

    await book(alice.token, { payWith: 'gateway' }).expect(201);
    await t.mongo.collection('space_offers').updateOne({ _id: new Types.ObjectId(o.id) }, { $set: { expiresAt: new Date(Date.now() - 1000) } });
    await t.app.get(BookingsExpiryJob).run(new Date(Date.now() + 20 * 60_000));
    expect((await offerRow(o.id))!.status).toBe('booked');
  });

  it('a failed first payment (insufficient wallet) leaves the offer active', async () => {
    const poor = await createUser(t, '09121800009');
    const token = (await login(t, '09121800009')).token;
    const o = await offer();
    expect(poor.id).toBeDefined();
    await book(token).expect(402);
    expect((await offerRow(o.id))!.status).toBe('active');
  });

  it('cancelling an unpaid hold restores the offer', async () => {
    const o = await offer();
    const held = await book(alice.token, { payWith: 'gateway' }).expect(201);
    await t.http().post(`/api/v1/bookings/${held.body.booking.id}/cancel`).set(auth(alice.token)).send({}).expect(200);
    expect((await offerRow(o.id))!.status).toBe('active');
  });

  it('availability slots carry the active offer', async () => {
    const o = await offer();
    const r = await t.http().get(`/api/v1/spaces/${spaceId}/availability?from=${sat}&days=1`).expect(200);
    const slots = r.body[0].slots as { start: string; offer?: { percent: number; finalPrice: number } }[];
    expect(slots.find((s) => s.start === '18:00')!.offer).toEqual({ percent: 30, finalPrice: 210000 });
    expect(slots.find((s) => s.start === '17:00')!.offer).toBeUndefined();
    await t.http().post(`/api/v1/offers/mine/${o.id}/pause`).set(auth(manager)).expect(200);
    const again = await t.http().get(`/api/v1/spaces/${spaceId}/availability?from=${sat}&days=1`).expect(200);
    expect(again.body[0].slots.find((s: { start: string }) => s.start === '18:00').offer).toBeUndefined();
  });

  it('a multi-unit offer shows on its first slot only with the multi-hour price when units match', async () => {
    await offer({ start: '10:00', units: 2 });
    expect((await quote(alice.token, { start: '10:00', units: 2 }).expect(201)).body.breakdown.finalPayable).toBe(420000);
    expect((await quote(alice.token, { start: '10:00', units: 1 }).expect(201)).body.breakdown.finalPayable).toBe(300000);
  });

  it('offer creation refuses a slot that is already booked or held (409)', async () => {
    await book(alice.token, { payWith: 'gateway' }).expect(201);
    await t.http().post('/api/v1/offers/mine').set(auth(manager)).send({ spaceId, date: sat, start: '18:00', units: 1, discountPercent: 30, expiresAt: inHours(24) }).expect(409);
  });

  it('activating a paused offer whose slot got booked is refused (409)', async () => {
    const o = await offer();
    await t.http().post(`/api/v1/offers/mine/${o.id}/pause`).set(auth(manager)).expect(200);
    await book(alice.token).expect(201);
    await t.http().post(`/api/v1/offers/mine/${o.id}/activate`).set(auth(manager)).expect(409);
  });
});
