import { Types } from 'mongoose';
import { createTestApp, TestApp } from './test-app.js';
import { adminLogin, auth, createUser, login } from './helpers.js';
import { payOnMockGateway } from './club-helpers.js';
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
const MIN = 60_000;

describe('bookings: create, pay, cancel, expire', () => {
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
    spaceId = await publishSpace();
    alice = await customer('09121800001');
    bob = await customer('09121800002');
  });

  async function publishSpace(over: Record<string, unknown> = {}) {
    const r = await t.http().post('/api/v1/spaces/mine').set(auth(manager)).send(await spaceBody(t, manager, { schedule: ALL_WEEK, ...over })).expect(201);
    await t.http().post(`/api/v1/admin/spaces/${r.body.id}/approve`).set(auth(admin)).expect(200);
    return r.body.id as string;
  }
  async function customer(mobile: string, funds = 5_000_000) {
    const u = await createUser(t, mobile);
    const token = (await login(t, mobile)).token;
    if (funds) await fund(u.id, funds);
    return { token, id: u.id as string };
  }
  const fund = (id: string, amount: number) =>
    t.app.get(WalletService).credit(id, amount, { kind: 'adjustment', description: 'شارژ', idempotencyKey: `fund:${id}:${amount}:${Math.random()}` });
  const balance = (id: string) => t.app.get(WalletService).balance(id);
  const book = (token: string, over: Record<string, unknown> = {}) =>
    t.http().post('/api/v1/bookings').set(auth(token)).send({ spaceId, date: sat, start: '18:00', units: 1, payWith: 'wallet', ...over });
  const patchSpaces = (spaces: Record<string, unknown>) => t.http().patch('/api/v1/admin/settings').set(auth(admin)).send({ spaces }).expect(200);
  const bookings = () => t.mongo.collection('bookings');
  const keys = () => t.mongo.collection('booking_slots').find({}).toArray();
  const oid = (id: string) => new Types.ObjectId(id);
  const job = () => t.app.get(BookingsExpiryJob);
  const notified = (userId: string, type: string) => t.mongo.collection('notifications').countDocuments({ userId: oid(userId), type });

  describe('create and wallet payment', () => {
    it('books, debits the wallet once and confirms; the price breakdown is stored', async () => {
      const r = await book(alice.token, { units: 2 }).expect(201);
      expect(r.body).toMatchObject({
        spaceId, date: sat, start: '18:00', end: '20:00', durationMinutes: 120, status: 'confirmed', paymentStatus: 'paid',
        price: { originalPrice: 600000, clubDiscount: 0, couponDiscount: 0, totalDiscount: 0, finalPayable: 600000 },
      });
      expect(r.body.holdExpiresAt).toBeUndefined();
      expect(await balance(alice.id)).toBe(4_400_000);
      expect(await keys()).toHaveLength(2);
      const mine = await t.http().get('/api/v1/bookings/mine').set(auth(alice.token)).expect(200);
      expect(mine.body.items).toHaveLength(1);
      const owner = (await t.mongo.collection('spaces').findOne({ _id: oid(spaceId) }))!.ownerId.toString();
      expect(await notified(alice.id, 'booking_created')).toBe(1);
      expect(await notified(owner, 'booking_created')).toBe(1);
    });

    it('with owner confirmation enabled a paid booking waits as pending', async () => {
      await patchSpaces({ ownerConfirmation: true });
      const r = await book(alice.token).expect(201);
      expect(r.body).toMatchObject({ status: 'pending', paymentStatus: 'paid' });
    });

    it('a session space is priced once per window', async () => {
      const sid = await publishSpace({ pricingType: 'session', basePrice: 450000, schedule: [{ day: 0, start: '09:00', end: '11:00' }] });
      const r = await book(alice.token, { spaceId: sid, start: '09:00' }).expect(201);
      expect(r.body).toMatchObject({ end: '11:00', durationMinutes: 120, price: { finalPayable: 450000 } });
    });

    it('10 parallel bookings of the same slot: exactly one 201, nine 409, one booking and one set of keys', async () => {
      const rivals = await Promise.all(Array.from({ length: 10 }, (_, i) => customer(`0912190000${i}`)));
      const res = await Promise.all(rivals.map((c) => book(c.token, { units: 2 })));
      const codes = res.map((r) => r.status).sort();
      expect(codes).toEqual([201, 409, 409, 409, 409, 409, 409, 409, 409, 409]);
      expect(await bookings().countDocuments({})).toBe(1);
      expect(await bookings().countDocuments({ status: { $in: ['pending', 'confirmed'] } })).toBe(1);
      const rows = await keys();
      expect(rows.map((k) => k.key).sort()).toEqual([`${spaceId}|${sat}|18:00`, `${spaceId}|${sat}|19:00`]);
      const winner = res.findIndex((r) => r.status === 201);
      for (const [i, c] of rivals.entries()) expect(await balance(c.id)).toBe(i === winner ? 5_000_000 - 600000 : 5_000_000);
    });

    it('overlapping ranges conflict and adjacent ranges do not', async () => {
      await book(alice.token, { start: '19:00' }).expect(201);
      expect((await book(bob.token, { start: '18:00', units: 2 }).expect(409)).body.code).toBe('SLOT_TAKEN');
      await book(bob.token, { start: '18:00', units: 1 }).expect(201);
    });

    it('never creates a hold for invalid targets', async () => {
      const out = [
        book(alice.token, { start: '07:00' }),
        book(alice.token, { start: '19:00', units: 2 }),
        book(alice.token, { date: addDays(tehranDate(), -1) }),
        book(alice.token, { date: addDays(tehranDate(), 61) }),
        book(alice.token, { units: 5 }),
        book(alice.token, { payWith: 'cash' }),
        book(alice.token, { date: '2026-02-30' }),
      ];
      for (const r of out) expect((await r).status).toBe(400);
      await book(alice.token, { spaceId: 'nope' }).expect(404);
      await book(alice.token, { spaceId: new Types.ObjectId().toString() }).expect(404);
      expect(await bookings().countDocuments({})).toBe(0);
      expect(await keys()).toHaveLength(0);
    });

    it('closed weekday: no hold', async () => {
      const sid = await publishSpace({ schedule: [{ day: 3, start: '10:00', end: '12:00' }] });
      await book(alice.token, { spaceId: sid, start: '10:00' }).expect(400);
      expect(await keys()).toHaveLength(0);
    });

    it('unpublished or inactive spaces are not bookable', async () => {
      const pending = (await t.http().post('/api/v1/spaces/mine').set(auth(manager)).send(await spaceBody(t, manager, { schedule: ALL_WEEK })).expect(201)).body.id;
      await book(alice.token, { spaceId: pending }).expect(404);
      await t.http().post(`/api/v1/spaces/mine/${spaceId}/active`).set(auth(manager)).send({ active: false }).expect(200);
      await book(alice.token, { spaceId }).expect(404);
      expect(await keys()).toHaveLength(0);
    });

    it('owners cannot book their own space; super admins cannot book; anonymous is 401', async () => {
      await book(manager).expect(403);
      await book(admin).expect(403);
      await t.http().post('/api/v1/bookings').send({}).expect(401);
      expect(await keys()).toHaveLength(0);
    });

    it('insufficient wallet balance: 402 and no hold, booking or keys left', async () => {
      const poor = await customer('09121800009', 100_000);
      const r = await book(poor.token).expect(402);
      expect(r.body.code).toBe('INSUFFICIENT_BALANCE');
      expect(await bookings().countDocuments({})).toBe(0);
      expect(await keys()).toHaveLength(0);
      expect(await balance(poor.id)).toBe(100_000);
      await book(alice.token).expect(201);
    });
  });

  describe('pay a held booking', () => {
    const hold = async (token = alice.token, over: Record<string, unknown> = {}) => {
      const r = await book(token, { payWith: 'gateway', ...over }).expect(201);
      return r.body as { booking: { id: string; status: string; paymentStatus: string; holdExpiresAt: string }; redirectUrl: string };
    };

    it('a gateway booking is held (pending/unpaid with an expiry) until paid', async () => {
      const r = await hold();
      expect(r.booking).toMatchObject({ status: 'pending', paymentStatus: 'unpaid' });
      expect(new Date(r.booking.holdExpiresAt).getTime()).toBeGreaterThan(Date.now() + 10 * MIN);
      expect(r.redirectUrl).toContain('/');
      expect(await keys()).toHaveLength(1);
      await book(bob.token).expect(409);
    });

    it('the gateway callback pays once even if it arrives twice; it confirms the booking', async () => {
      const r = await hold();
      const trackId = r.redirectUrl.split('/').pop()!;
      const cb = await payOnMockGateway(t, trackId);
      await t.http().get(cb).expect(302);
      await t.http().get(cb).expect(302);
      const b = (await t.http().get(`/api/v1/bookings/${r.booking.id}`).set(auth(alice.token)).expect(200)).body;
      expect(b).toMatchObject({ status: 'confirmed', paymentStatus: 'paid' });
      expect(await t.mongo.collection('payments').countDocuments({ refId: r.booking.id, status: 'paid' })).toBe(1);
      expect(await notified(alice.id, 'booking_created')).toBe(1);
      expect(await balance(alice.id)).toBe(5_000_000);
    });

    it('double-clicking pay (two parallel requests) debits the wallet once', async () => {
      const r = await hold();
      const pay = () => t.http().post(`/api/v1/bookings/${r.booking.id}/pay`).set(auth(alice.token)).send({ payWith: 'wallet' });
      const [a, b] = await Promise.all([pay(), pay()]);
      expect([a.status, b.status].every((s) => s === 200)).toBe(true);
      expect(await balance(alice.id)).toBe(4_700_000);
      expect(await t.mongo.collection('wallet_entries').countDocuments({ userId: oid(alice.id), kind: 'space_booking' })).toBe(1);
      expect((await bookings().findOne({ _id: oid(r.booking.id) }))!.paymentStatus).toBe('paid');
      await pay().expect(409);
      expect(await balance(alice.id)).toBe(4_700_000);
    });

    it('resuming with too little balance keeps the hold', async () => {
      const poor = await customer('09121800009', 1000);
      const r = await hold(poor.token);
      await t.http().post(`/api/v1/bookings/${r.booking.id}/pay`).set(auth(poor.token)).send({ payWith: 'wallet' }).expect(402);
      expect((await bookings().findOne({ _id: oid(r.booking.id) }))!.status).toBe('pending');
      expect(await keys()).toHaveLength(1);
    });

    it('an unpaid hold past its expiry is released by the job and the slot can be booked again', async () => {
      const r = await hold();
      await bookings().updateOne({ _id: oid(r.booking.id) }, { $set: { holdExpiresAt: new Date(Date.now() - MIN) } });
      expect((await job().run()).holdsReleased).toBe(1);
      expect(await keys()).toHaveLength(0);
      const b = await bookings().findOne({ _id: oid(r.booking.id) });
      expect(b).toMatchObject({ status: 'cancelled', paymentStatus: 'unpaid' });
      expect((await job().run()).holdsReleased).toBe(0);
      await book(bob.token).expect(201);
    });

    it('a fresh hold is left alone by the job', async () => {
      await hold();
      expect((await job().run()).holdsReleased).toBe(0);
      expect(await keys()).toHaveLength(1);
    });

    it('an expired hold not yet swept does not block the next customer', async () => {
      const r = await hold();
      await bookings().updateOne({ _id: oid(r.booking.id) }, { $set: { holdExpiresAt: new Date(Date.now() - MIN) } });
      await book(bob.token).expect(201);
      expect((await bookings().findOne({ _id: oid(r.booking.id) }))!.status).toBe('cancelled');
      expect(await keys()).toHaveLength(1);
    });

    it('paying an expired hold is 409 and leaves the new holder of the slot untouched', async () => {
      const r = await hold();
      await bookings().updateOne({ _id: oid(r.booking.id) }, { $set: { holdExpiresAt: new Date(Date.now() - MIN) } });
      const pay = () => t.http().post(`/api/v1/bookings/${r.booking.id}/pay`).set(auth(alice.token)).send({ payWith: 'wallet' });
      await pay().expect(409);
      expect(await balance(alice.id)).toBe(5_000_000);
      const other = (await book(bob.token).expect(201)).body;
      await pay().expect(409);
      expect(await balance(alice.id)).toBe(5_000_000);
      expect((await bookings().findOne({ _id: oid(other.id) }))!.status).toBe('confirmed');
      expect(await keys()).toHaveLength(1);
    });

    it('a failed gateway payment leaves the hold, and the expired hold is marked failed', async () => {
      const r = await hold();
      await t.http().get(await payOnMockGateway(t, r.redirectUrl.split('/').pop()!, false)).expect(302);
      expect((await bookings().findOne({ _id: oid(r.booking.id) }))!.paymentStatus).toBe('unpaid');
      await bookings().updateOne({ _id: oid(r.booking.id) }, { $set: { holdExpiresAt: new Date(Date.now() - MIN) } });
      await job().run();
      expect(await bookings().findOne({ _id: oid(r.booking.id) })).toMatchObject({ status: 'cancelled', paymentStatus: 'failed' });
    });

    it('a gateway payment arriving after the booking was cancelled goes back to the wallet', async () => {
      const r = await hold();
      await t.http().post(`/api/v1/bookings/${r.booking.id}/cancel`).set(auth(alice.token)).send({}).expect(200);
      await t.http().get(await payOnMockGateway(t, r.redirectUrl.split('/').pop()!)).expect(302);
      expect((await bookings().findOne({ _id: oid(r.booking.id) }))!.status).toBe('cancelled');
      expect(await balance(alice.id)).toBe(5_300_000);
    });
  });

  describe('cancel', () => {
    it('cancelling before the free-cancel deadline refunds in full, once', async () => {
      const b = (await book(alice.token, { units: 2 }).expect(201)).body;
      const cancel = () => t.http().post(`/api/v1/bookings/${b.id}/cancel`).set(auth(alice.token)).send({ reason: 'برنامه تغییر کرد' });
      const r = await cancel().expect(200);
      expect(r.body).toMatchObject({ status: 'cancelled', paymentStatus: 'refunded', refundAmount: 600000 });
      expect(await balance(alice.id)).toBe(5_000_000);
      await cancel().expect(409);
      expect(await balance(alice.id)).toBe(5_000_000);
      expect(await keys()).toHaveLength(0);
      await book(bob.token, { units: 2 }).expect(201);
      const owner = (await t.mongo.collection('spaces').findOne({ _id: oid(spaceId) }))!.ownerId.toString();
      expect(await notified(owner, 'booking_cancelled')).toBe(1);
    });

    it('two parallel cancels refund once', async () => {
      const b = (await book(alice.token).expect(201)).body;
      const res = await Promise.all([0, 1].map(() => t.http().post(`/api/v1/bookings/${b.id}/cancel`).set(auth(alice.token)).send({})));
      expect(res.map((r) => r.status).sort()).toEqual([200, 409]);
      expect(await balance(alice.id)).toBe(5_000_000);
    });

    it('cancelling inside the free-cancel window refunds nothing', async () => {
      await patchSpaces({ freeCancelHours: 720 });
      const b = (await book(alice.token).expect(201)).body;
      const r = await t.http().post(`/api/v1/bookings/${b.id}/cancel`).set(auth(alice.token)).send({}).expect(200);
      expect(r.body).toMatchObject({ status: 'cancelled', paymentStatus: 'paid', refundAmount: 0 });
      expect(await balance(alice.id)).toBe(4_700_000);
      expect(await keys()).toHaveLength(0);
    });

    it('cancelling after the start time is 409', async () => {
      const b = (await book(alice.token).expect(201)).body;
      await bookings().updateOne({ _id: oid(b.id) }, { $set: { startsAt: new Date(Date.now() - MIN) } });
      await t.http().post(`/api/v1/bookings/${b.id}/cancel`).set(auth(alice.token)).send({}).expect(409);
      expect(await balance(alice.id)).toBe(4_700_000);
    });

    it('cancelling an unpaid hold frees the slot without a refund', async () => {
      const r = (await book(alice.token, { payWith: 'gateway' }).expect(201)).body;
      const c = await t.http().post(`/api/v1/bookings/${r.booking.id}/cancel`).set(auth(alice.token)).send({}).expect(200);
      expect(c.body).toMatchObject({ status: 'cancelled', paymentStatus: 'unpaid' });
      expect(await keys()).toHaveLength(0);
    });
  });

  describe('access and listing', () => {
    it('another user cannot read, pay or cancel a booking (404)', async () => {
      const b = (await book(alice.token, { payWith: 'gateway' }).expect(201)).body.booking;
      const id = b.id;
      await t.http().get(`/api/v1/bookings/${id}`).set(auth(bob.token)).expect(404);
      await t.http().post(`/api/v1/bookings/${id}/pay`).set(auth(bob.token)).send({ payWith: 'wallet' }).expect(404);
      await t.http().post(`/api/v1/bookings/${id}/cancel`).set(auth(bob.token)).send({}).expect(404);
      await t.http().get('/api/v1/bookings/not-an-id').set(auth(alice.token)).expect(404);
      expect(await balance(bob.id)).toBe(5_000_000);
      expect((await t.http().get('/api/v1/bookings/mine').set(auth(bob.token)).expect(200)).body.items).toHaveLength(0);
    });

    it('lists by tab and status', async () => {
      const a = (await book(alice.token, { start: '10:00' }).expect(201)).body;
      const c = (await book(alice.token, { start: '12:00' }).expect(201)).body;
      await t.http().post(`/api/v1/bookings/${c.id}/cancel`).set(auth(alice.token)).send({}).expect(200);
      const p = (await book(alice.token, { start: '14:00' }).expect(201)).body;
      await bookings().updateOne({ _id: oid(p.id) }, { $set: { startsAt: new Date(Date.now() - 2 * 60 * MIN), endsAt: new Date(Date.now() - 60 * MIN) } });
      const ids = async (q: string) => (await t.http().get(`/api/v1/bookings/mine?${q}`).set(auth(alice.token)).expect(200)).body.items.map((x: { id: string }) => x.id);
      expect(await ids('tab=upcoming')).toEqual([a.id]);
      expect(await ids('tab=past')).toEqual([p.id]);
      expect(await ids('tab=cancelled')).toEqual([c.id]);
      expect(await ids('status=cancelled')).toEqual([c.id]);
      await t.http().get('/api/v1/bookings/mine?status=bogus').set(auth(alice.token)).expect(400);
    });
  });

  describe('expiry job', () => {
    it('marks ended confirmed bookings completed and notifies the customer', async () => {
      const b = (await book(alice.token).expect(201)).body;
      expect((await job().run()).completed).toBe(0);
      await bookings().updateOne({ _id: oid(b.id) }, { $set: { startsAt: new Date(Date.now() - 120 * MIN), endsAt: new Date(Date.now() - 60 * MIN) } });
      expect((await job().run()).completed).toBe(1);
      expect((await bookings().findOne({ _id: oid(b.id) }))!.status).toBe('completed');
      expect(await notified(alice.id, 'booking_completed')).toBe(1);
      expect((await job().run()).completed).toBe(0);
    });

    it('is not scheduled under NODE_ENV=test', () => {
      expect(job().isScheduled()).toBe(false);
    });
  });

});
