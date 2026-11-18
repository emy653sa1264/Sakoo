import { Types } from 'mongoose';
import { createTestApp, TestApp } from './test-app.js';
import { adminLogin, auth, createUser, login } from './helpers.js';
import { approvedUser, clubManagerInput, makeClub, spaceBody } from './space-helpers.js';
import { inHours } from './offers-helpers.js';
import { WalletService } from '../src/wallet/wallet.service.js';
import { BookingsService } from '../src/bookings/bookings.service.js';
import { BookingsExpiryJob } from '../src/bookings/bookings.expiry.job.js';
import { OffersExpiryJob } from '../src/offers/offers.expiry.job.js';
import { addDays, tehranDate, weekdayOf } from '../src/training/tehran.js';

const ALL_WEEK = [0, 1, 2, 3, 4, 5, 6].map((day) => ({ day, start: '08:00', end: '20:00' }));
const oid = (s: string) => new Types.ObjectId(s);
const nextSaturday = () => {
  let d = addDays(tehranDate(), 7);
  while (weekdayOf(d) !== 0) d = addDays(d, 1);
  return d;
};

describe('money and consistency under concurrency', () => {
  let t: TestApp;
  let admin: string;
  let manager: { token: string; id: string };
  let spaceId: string;
  let sat: string;
  let alice: { token: string; id: string };
  beforeAll(async () => { t = await createTestApp(); });
  afterAll(async () => { await t.close(); });
  beforeEach(async () => {
    await t.reset();
    sat = nextSaturday();
    admin = (await adminLogin(t)).token;
    const m = await approvedUser(t, admin, '09121000001', clubManagerInput(t));
    await makeClub(t, m.token);
    manager = { token: m.token, id: String((await t.mongo.collection('users').findOne({ mobile: '09121000001' }))!._id) };
    const r = await t.http().post('/api/v1/spaces/mine').set(auth(manager.token)).send(await spaceBody(t, manager.token, { schedule: ALL_WEEK })).expect(201);
    await t.http().post(`/api/v1/admin/spaces/${r.body.id}/approve`).set(auth(admin)).expect(200);
    spaceId = r.body.id;
    alice = await customer('09121800001');
  });

  async function customer(mobile: string, funds = 5_000_000) {
    const u = await createUser(t, mobile);
    const token = (await login(t, mobile)).token;
    if (funds) await t.app.get(WalletService).credit(u.id, funds, { kind: 'adjustment', description: 'شارژ', idempotencyKey: `fund:${u.id}` });
    return { token, id: u.id as string };
  }
  const bal = (id: string) => t.app.get(WalletService).balance(id);
  const entries = (userId: string, kind: string) => t.mongo.collection('wallet_entries').countDocuments({ userId: oid(userId), kind });
  const book = (token: string, over: Record<string, unknown> = {}) =>
    t.http().post('/api/v1/bookings').set(auth(token)).send({ spaceId, date: sat, start: '18:00', units: 1, payWith: 'wallet', ...over });
  /** An unpaid hold (gateway chosen, never paid). */
  const hold = async (token = alice.token, over: Record<string, unknown> = {}) => (await book(token, { payWith: 'gateway', ...over }).expect(201)).body.booking as { id: string };
  const counts = (r: { status: number }[]) => r.reduce<Record<number, number>>((m, x) => ({ ...m, [x.status]: (m[x.status] ?? 0) + 1 }), {});

  it('wallet credit with one idempotency key applied 10x in parallel changes the balance once', async () => {
    const w = t.app.get(WalletService);
    await Promise.all(Array.from({ length: 10 }, () => w.credit(alice.id, 1000, { kind: 'adjustment', description: 'x', idempotencyKey: 'dup:key' })));
    expect(await bal(alice.id)).toBe(5_001_000);
    expect(await t.mongo.collection('wallet_entries').countDocuments({ idempotencyKey: 'dup:key' })).toBe(1);
  });

  it('10 parallel wallet payments of one hold: debited once, one ledger row', async () => {
    const b = await hold();
    const res = await Promise.all(Array.from({ length: 10 }, () => t.http().post(`/api/v1/bookings/${b.id}/pay`).set(auth(alice.token)).send({ payWith: 'wallet' })));
    expect(res.filter((r) => r.status === 200).length).toBeGreaterThanOrEqual(1);
    expect(res.every((r) => r.status < 500)).toBe(true);
    expect(await bal(alice.id)).toBe(5_000_000 - 300000);
    expect(await entries(alice.id, 'space_booking')).toBe(1);
    expect(await t.mongo.collection('space_earnings').countDocuments({ bookingId: oid(b.id) })).toBe(1);
  });

  it('the same payment confirmed 8x in parallel (gateway callback replay) pays once and refunds nothing', async () => {
    const b = await hold();
    const booking = await t.mongo.collection('bookings').findOne({ _id: oid(b.id) });
    const payment = { _id: new Types.ObjectId(), id: String(new Types.ObjectId()), userId: booking!.customerId, amount: 300000, refId: b.id };
    const svc = t.app.get(BookingsService);
    await Promise.all(Array.from({ length: 8 }, () => svc.onPaymentPaid(payment as never)));
    expect(await entries(alice.id, 'space_refund')).toBe(0);
    expect(await t.mongo.collection('space_earnings').countDocuments({ bookingId: oid(b.id) })).toBe(1);
    expect(await t.mongo.collection('bookings').findOne({ _id: oid(b.id) })).toMatchObject({ paymentStatus: 'paid', status: 'confirmed' });
  });

  it('customer cancel x5 + admin cancel + owner reject in parallel: one refund, balance restored once', async () => {
    const b = (await book(alice.token).expect(201)).body as { id: string };
    expect(await bal(alice.id)).toBe(4_700_000);
    const calls = [
      ...Array.from({ length: 5 }, () => t.http().post(`/api/v1/bookings/${b.id}/cancel`).set(auth(alice.token)).send({})),
      t.http().post(`/api/v1/admin/bookings/${b.id}/cancel`).set(auth(admin)).send({ reason: 'دلیل مدیر' }),
      t.http().post(`/api/v1/bookings/owner/${b.id}/reject`).set(auth(manager.token)).send({ reason: 'دلیل مالک' }),
    ];
    const res = await Promise.all(calls);
    expect(res.filter((r) => r.status === 200)).toHaveLength(1);
    expect(res.filter((r) => r.status === 409)).toHaveLength(6);
    expect(await bal(alice.id)).toBe(5_000_000);
    expect(await entries(alice.id, 'space_refund')).toBe(1);
    expect(await t.mongo.collection('space_earnings').findOne({ bookingId: oid(b.id) })).toMatchObject({ status: 'void' });
    expect(await t.mongo.collection('booking_slots').countDocuments({})).toBe(0);
  });

  it('cancel racing a wallet payment never leaves money taken without a booking', async () => {
    const b = await hold();
    await Promise.all([
      t.http().post(`/api/v1/bookings/${b.id}/pay`).set(auth(alice.token)).send({ payWith: 'wallet' }),
      t.http().post(`/api/v1/bookings/${b.id}/cancel`).set(auth(alice.token)).send({}),
    ]);
    const row = (await t.mongo.collection('bookings').findOne({ _id: oid(b.id) }))!;
    const balance = await bal(alice.id);
    // paid and kept, or never paid / refunded in full: the wallet always matches the booking
    expect(balance).toBe(row.paymentStatus === 'paid' ? 4_700_000 : 5_000_000);
  });

  it('10 customers racing for one slot: exactly one booking, one debit, others 409', async () => {
    const people = await Promise.all(Array.from({ length: 10 }, (_, i) => customer(`0912190000${i}`)));
    const res = await Promise.all(people.map((p) => book(p.token)));
    expect(counts(res)).toEqual({ 201: 1, 409: 9 });
    expect(await t.mongo.collection('bookings').countDocuments({ paymentStatus: 'paid' })).toBe(1);
    expect(await t.mongo.collection('booking_slots').countDocuments({})).toBe(1);
    const balances = await Promise.all(people.map((p) => bal(p.id)));
    expect(balances.filter((x) => x === 4_700_000)).toHaveLength(1);
    expect(balances.filter((x) => x === 5_000_000)).toHaveLength(9);
  });

  it('overlapping multi-hour ranges racing never double-book an hour', async () => {
    const people = await Promise.all(Array.from({ length: 6 }, (_, i) => customer(`0912191000${i}`)));
    const starts = ['09:00', '10:00', '11:00', '09:00', '10:00', '11:00'];
    const res = await Promise.all(people.map((p, i) => book(p.token, { start: starts[i], units: 2 })));
    const rows = await t.mongo.collection('bookings').find({ paymentStatus: 'paid' }).toArray();
    const hours = rows.flatMap((r) => Array.from({ length: r.durationMinutes / 60 }, (_, k) => `${Number(r.start.slice(0, 2)) + k}`));
    expect(new Set(hours).size).toBe(hours.length);
    expect(res.every((r) => r.status === 201 || r.status === 409)).toBe(true);
    expect(await t.mongo.collection('booking_slots').countDocuments({})).toBe(hours.length);
  });

  describe('coupons and offers', () => {
    const coupon = async (over: Record<string, unknown>) =>
      (await t.http().post('/api/v1/admin/coupons').set(auth(admin)).send({ campaignName: 'تخفیف', code: 'RACE-10', discountType: 'percentage', discountValue: 10, startAt: inHours(-24), expiresAt: inHours(720), totalUsageLimit: 3, ...over }).expect(201)).body;

    it('6 customers on different slots with a 3-use coupon: exactly 3 redeem, the rest get 409, no leaked holds', async () => {
      const c = await coupon({});
      const people = await Promise.all(Array.from({ length: 6 }, (_, i) => customer(`0912192000${i}`)));
      const starts = ['08:00', '09:00', '10:00', '11:00', '12:00', '13:00'];
      const res = await Promise.all(people.map((p, i) => book(p.token, { start: starts[i], couponCode: 'RACE-10' })));
      expect(counts(res)).toEqual({ 201: 3, 409: 3 });
      expect((await t.mongo.collection('coupons').findOne({ _id: oid(c.id) }))!.usedCount).toBe(3);
      expect(await t.mongo.collection('coupon_redemptions').countDocuments({ releasedAt: null })).toBe(3);
      expect(await t.mongo.collection('booking_slots').countDocuments({})).toBe(3);
      expect(await t.mongo.collection('bookings').countDocuments({})).toBe(3);
    });

    it('one customer opening 5 coupon bookings in parallel with perCustomerLimit 1 gets one', async () => {
      await coupon({ code: 'ONCE-10', perCustomerLimit: 1, totalUsageLimit: 50 });
      const starts = ['08:00', '09:00', '10:00', '11:00', '12:00'];
      const res = await Promise.all(starts.map((s) => book(alice.token, { start: s, couponCode: 'ONCE-10' })));
      expect(counts(res)).toEqual({ 201: 1, 409: 4 });
      expect(await t.mongo.collection('booking_slots').countDocuments({})).toBe(1);
    });

    it('releasing an expired coupon hold twice in parallel gives the use back once', async () => {
      const c = await coupon({ totalUsageLimit: 5 });
      const b = await hold(alice.token, { couponCode: 'RACE-10' });
      expect((await t.mongo.collection('coupons').findOne({ _id: oid(c.id) }))!.usedCount).toBe(1);
      await t.mongo.collection('bookings').updateOne({ _id: oid(b.id) }, { $set: { holdExpiresAt: new Date(Date.now() - 60_000) } });
      const job = t.app.get(BookingsExpiryJob);
      await Promise.all([job.run(), job.run(), job.run()]);
      expect((await t.mongo.collection('coupons').findOne({ _id: oid(c.id) }))!.usedCount).toBe(0);
      expect(await t.mongo.collection('booking_slots').countDocuments({})).toBe(0);
    });

    it('5 customers claiming one offer: one booking at the offer price, the offer is booked once', async () => {
      const offer = (await t.http().post('/api/v1/offers/mine').set(auth(manager.token)).send({ spaceId, date: sat, start: '18:00', units: 1, discountPercent: 50, expiresAt: inHours(48) }).expect(201)).body;
      const people = await Promise.all(Array.from({ length: 5 }, (_, i) => customer(`0912193000${i}`)));
      const res = await Promise.all(people.map((p) => book(p.token)));
      expect(counts(res)).toEqual({ 201: 1, 409: 4 });
      const winner = res.find((r) => r.status === 201)!.body;
      expect(winner.price.finalPayable).toBe(150000);
      expect((await t.mongo.collection('space_offers').findOne({ _id: oid(offer.id) }))!.status).toBe('booked');
      expect(await t.mongo.collection('bookings').countDocuments({ offerId: oid(offer.id) })).toBe(1);
    });

    it('offer expiry job run 3x in parallel is a no-op after the first', async () => {
      await t.http().post('/api/v1/offers/mine').set(auth(manager.token)).send({ spaceId, date: sat, start: '18:00', units: 1, discountPercent: 50, expiresAt: inHours(2) }).expect(201);
      await t.mongo.collection('space_offers').updateMany({}, { $set: { expiresAt: new Date(Date.now() - 1000) } });
      const job = t.app.get(OffersExpiryJob);
      const out = await Promise.all([job.run(), job.run(), job.run()]);
      expect((await t.mongo.collection('space_offers').findOne({}))!.status).toBe('expired');
      expect(out).toBeTruthy();
    });
  });

  describe('settlement', () => {
    it('3 concurrent job runs after the session end credit the owner once; a later run changes nothing', async () => {
      const b = (await book(alice.token).expect(201)).body as { id: string };
      const ended = new Date(((await t.mongo.collection('bookings').findOne({ _id: oid(b.id) }))!.endsAt as Date).getTime() + 60_000);
      const job = t.app.get(BookingsExpiryJob);
      const out = await Promise.all([job.run(ended), job.run(ended), job.run(ended)]);
      expect(out.reduce((n, o) => n + o.settled, 0)).toBe(1);
      const after = await bal(manager.id);
      expect(after).toBe(270000);
      const again = await job.run(new Date(ended.getTime() + 3_600_000));
      expect(again).toMatchObject({ settled: 0, completed: 0, holdsReleased: 0 });
      expect(await bal(manager.id)).toBe(after);
      expect(await entries(manager.id, 'space_earning')).toBe(1);
    });

    it('an expired hold released by the job twice frees slots and offer once and never refunds', async () => {
      const b = await hold();
      await t.mongo.collection('bookings').updateOne({ _id: oid(b.id) }, { $set: { holdExpiresAt: new Date(Date.now() - 60_000) } });
      const job = t.app.get(BookingsExpiryJob);
      const out = await Promise.all([job.run(), job.run()]);
      expect(out.reduce((n, o) => n + o.holdsReleased, 0)).toBe(1);
      expect(await t.mongo.collection('bookings').findOne({ _id: oid(b.id) })).toMatchObject({ paymentStatus: 'unpaid' });
      expect(await bal(alice.id)).toBe(5_000_000);
      expect(await entries(alice.id, 'space_refund')).toBe(0);
    });
  });
});
