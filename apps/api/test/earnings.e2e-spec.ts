import { Types } from 'mongoose';
import { createTestApp, TestApp } from './test-app.js';
import { adminLogin, auth, createUser, login } from './helpers.js';
import { approvedUser, clubManagerInput, coachRegistration, makeClub, spaceBody } from './space-helpers.js';
import { WalletService } from '../src/wallet/wallet.service.js';
import { BookingsExpiryJob } from '../src/bookings/bookings.expiry.job.js';
import { BookingsService } from '../src/bookings/bookings.service.js';
import { addDays, tehranDate, weekdayOf } from '../src/training/tehran.js';

const nextSaturday = () => {
  let d = addDays(tehranDate(), 7);
  while (weekdayOf(d) !== 0) d = addDays(d, 1);
  return d;
};
const ALL_WEEK = [0, 1, 2, 3, 4, 5, 6].map((day) => ({ day, start: '08:00', end: '20:00' }));
const oid = (s: string) => new Types.ObjectId(s);

describe('phase 5: commission and owner earnings', () => {
  let t: TestApp;
  let admin: string;
  let manager: { token: string; id: string };
  let coach: { token: string; id: string };
  let spaceX: string;
  let spaceY: string;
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
    const c = await approvedUser(t, admin, '09121000002', coachRegistration(t));
    manager = { token: m.token, id: await userId('09121000001') };
    coach = { token: c.token, id: await userId('09121000002') };
    spaceX = await publish(manager.token);
    spaceY = await publish(coach.token);
    const u = await createUser(t, '09121800001');
    alice = { token: (await login(t, '09121800001')).token, id: u.id as string };
    await t.app.get(WalletService).credit(alice.id, 50_000_000, { kind: 'adjustment', description: 'شارژ', idempotencyKey: 'fund-alice' });
  });

  const userId = async (mobile: string) => String((await t.mongo.collection('users').findOne({ mobile }))!._id);
  async function publish(owner: string) {
    const r = await t.http().post('/api/v1/spaces/mine').set(auth(owner)).send(await spaceBody(t, owner, { schedule: ALL_WEEK })).expect(201);
    await t.http().post(`/api/v1/admin/spaces/${r.body.id}/approve`).set(auth(admin)).expect(200);
    return r.body.id as string;
  }
  const book = async (spaceId: string, start = '18:00') =>
    (await t.http().post('/api/v1/bookings').set(auth(alice.token)).send({ spaceId, date: sat, start, units: 1, payWith: 'wallet' }).expect(201)).body as { id: string };
  const ledger = () => t.mongo.collection('space_earnings');
  const bal = (id: string) => t.app.get(WalletService).balance(id);
  const setCommission = (body: object) => t.http().patch('/api/v1/admin/commission').set(auth(admin)).send(body);
  const bookingEnd = async (id: string) => (await t.mongo.collection('bookings').findOne({ _id: oid(id) }))!.endsAt as Date;
  const afterEnd = (id: string) => bookingEnd(id).then((d) => new Date(d.getTime() + 60_000));

  describe('payment stores the commission and writes one ledger entry', () => {
    it('stores percent, commission and owner earning on the booking and the ledger (10% of 300000)', async () => {
      const b = await book(spaceX);
      const s = await t.mongo.collection('bookings').findOne({ _id: oid(b.id) });
      expect(s).toMatchObject({ commissionPercent: 10, commissionAmount: 30000, ownerEarning: 270000 });
      const rows = await ledger().find({}).toArray();
      expect(rows).toHaveLength(1);
      expect(rows[0]).toMatchObject({ bookingId: oid(b.id), ownerId: oid(manager.id), spaceId: oid(spaceX), gross: 300000, commissionPercent: 10, commissionAmount: 30000, ownerAmount: 270000, status: 'pending' });
    });

    it('a repeated paid callback never writes a second entry', async () => {
      const b = await book(spaceX);
      const booking = await t.mongo.collection('bookings').findOne({ _id: oid(b.id) });
      const fake = (id: string) => ({ _id: new Types.ObjectId(), id, refId: b.id, userId: booking!.customerId, amount: 300000 }) as never;
      await t.app.get(BookingsService).onPaymentPaid(fake('x')).catch(() => undefined);
      await t.app.get(BookingsService).onPaymentPaid(fake('y')).catch(() => undefined);
      expect(await ledger().countDocuments({})).toBe(1);
    });

    it('the unique index rejects a duplicate booking entry and the job back-fills a missing one once', async () => {
      const b = await book(spaceX);
      await expect(ledger().insertOne({ bookingId: oid(b.id) })).rejects.toThrow();
      await ledger().deleteMany({});
      const job = t.app.get(BookingsExpiryJob);
      await job.run();
      await job.run();
      const rows = await ledger().find({}).toArray();
      expect(rows).toHaveLength(1);
      expect(rows[0]).toMatchObject({ commissionAmount: 30000, ownerAmount: 270000 });
    });

    it('changing the percent leaves old entries untouched and applies to new bookings', async () => {
      const b1 = await book(spaceX, '08:00');
      await setCommission({ percent: 20 }).expect(200);
      const b2 = await book(spaceX, '10:00');
      const one = await ledger().findOne({ bookingId: oid(b1.id) });
      const two = await ledger().findOne({ bookingId: oid(b2.id) });
      expect(one).toMatchObject({ commissionPercent: 10, commissionAmount: 30000 });
      expect(two).toMatchObject({ commissionPercent: 20, commissionAmount: 60000, ownerAmount: 240000 });
      expect(await t.mongo.collection('bookings').findOne({ _id: oid(b1.id) })).toMatchObject({ commissionPercent: 10 });
    });

    it('precedence: space override > owner override > platform; 0% and 100% work', async () => {
      await t.http().put(`/api/v1/admin/commission/overrides/owner/${manager.id}`).set(auth(admin)).send({ percent: 5 }).expect(200);
      const a = await book(spaceX, '08:00');
      expect((await ledger().findOne({ bookingId: oid(a.id) }))!.commissionPercent).toBe(5);
      await t.http().put(`/api/v1/admin/commission/overrides/space/${spaceX}`).set(auth(admin)).send({ percent: 0 }).expect(200);
      const b = await book(spaceX, '10:00');
      expect(await ledger().findOne({ bookingId: oid(b.id) })).toMatchObject({ commissionPercent: 0, commissionAmount: 0, ownerAmount: 300000 });
      await t.http().put(`/api/v1/admin/commission/overrides/space/${spaceX}`).set(auth(admin)).send({ percent: 100 }).expect(200);
      const c = await book(spaceX, '12:00');
      expect(await ledger().findOne({ bookingId: oid(c.id) })).toMatchObject({ commissionPercent: 100, commissionAmount: 300000, ownerAmount: 0 });
      await t.http().delete(`/api/v1/admin/commission/overrides/space/${spaceX}`).set(auth(admin)).expect(200);
      await t.http().delete(`/api/v1/admin/commission/overrides/owner/${manager.id}`).set(auth(admin)).expect(200);
      const d = await book(spaceX, '14:00');
      expect((await ledger().findOne({ bookingId: oid(d.id) }))!.commissionPercent).toBe(10);
      const e = await book(spaceY, '08:00');
      expect((await ledger().findOne({ bookingId: oid(e.id) }))!.ownerId).toEqual(oid(coach.id));
    });
  });

  describe('settlement and refunds', () => {
    it('credits the owner wallet once after the session ends, not before', async () => {
      const b = await book(spaceX);
      const job = t.app.get(BookingsExpiryJob);
      await job.run(new Date());
      expect(await bal(manager.id)).toBe(0);
      const later = await afterEnd(b.id);
      await job.run(later);
      await job.run(later);
      await job.run(new Date(later.getTime() + 3_600_000));
      expect(await bal(manager.id)).toBe(270000);
      expect(await t.mongo.collection('wallet_entries').countDocuments({ userId: oid(manager.id), kind: 'space_earning' })).toBe(1);
      expect(await ledger().findOne({ bookingId: oid(b.id) })).toMatchObject({ status: 'settled' });
    });

    it('settling concurrently credits exactly once', async () => {
      const b = await book(spaceX);
      const later = await afterEnd(b.id);
      const job = t.app.get(BookingsExpiryJob);
      await job.run(later);
      await ledger().updateMany({}, { $set: { status: 'pending' }, $unset: { settledAt: '' } });
      await Promise.all([job.run(later), job.run(later), job.run(later)]);
      expect(await bal(manager.id)).toBe(270000);
    });

    it('a refund before settlement voids the entry; nothing is credited', async () => {
      const b = await book(spaceX);
      await t.http().post(`/api/v1/bookings/owner/${b.id}/reject`).set(auth(manager.token)).send({ reason: 'بسته است' }).expect(200);
      expect(await ledger().findOne({ bookingId: oid(b.id) })).toMatchObject({ status: 'void' });
      await t.app.get(BookingsExpiryJob).run(new Date(Date.now() + 30 * 86_400_000));
      expect(await bal(manager.id)).toBe(0);
      const mine = await t.http().get('/api/v1/earnings/mine').set(auth(manager.token)).expect(200);
      expect(mine.body.summary).toMatchObject({ pending: 0, settled: 0, commissionPaid: 0, bookings: 0 });
    });
  });

  describe('owner earnings view', () => {
    it('shows summary and rows for the caller only', async () => {
      const a = await book(spaceX, '08:00');
      await book(spaceX, '10:00');
      await book(spaceY, '08:00');
      await t.app.get(BookingsExpiryJob).run(await afterEnd(a.id));
      const mine = await t.http().get('/api/v1/earnings/mine').set(auth(manager.token)).expect(200);
      expect(mine.body.summary).toMatchObject({ gross: 600000, commissionPaid: 60000, bookings: 2 });
      expect(mine.body.summary.settled + mine.body.summary.pending).toBe(540000);
      expect(mine.body.items).toHaveLength(2);
      expect(mine.body.items.every((i: { spaceId: string }) => i.spaceId === spaceX)).toBe(true);
      const theirs = await t.http().get('/api/v1/earnings/mine').set(auth(coach.token)).expect(200);
      expect(theirs.body.items.map((i: { spaceId: string }) => i.spaceId)).toEqual([spaceY]);
      expect(theirs.body.summary.gross).toBe(300000);
    });

    it('pages and filters by date; rejects customers', async () => {
      await book(spaceX, '08:00');
      await book(spaceX, '10:00');
      const p = await t.http().get('/api/v1/earnings/mine?pageSize=1&page=2').set(auth(manager.token)).expect(200);
      expect(p.body).toMatchObject({ total: 2, page: 2 });
      expect(p.body.items).toHaveLength(1);
      const none = await t.http().get('/api/v1/earnings/mine?from=2000-01-01&to=2000-01-02').set(auth(manager.token)).expect(200);
      expect(none.body.total).toBe(0);
      const today = tehranDate();
      const all = await t.http().get(`/api/v1/earnings/mine?from=${today}&to=${today}`).set(auth(manager.token)).expect(200);
      expect(all.body.total).toBe(2);
      await t.http().get('/api/v1/earnings/mine?from=bad').set(auth(manager.token)).expect(400);
      await t.http().get('/api/v1/earnings/mine').set(auth(alice.token)).expect(403);
      await t.http().get('/api/v1/earnings/mine').expect(401);
    });
  });

  describe('admin', () => {
    it('non-admins get 403 on every admin route', async () => {
      for (const tk of [manager.token, alice.token]) {
        await t.http().get('/api/v1/admin/commission').set(auth(tk)).expect(403);
        await t.http().patch('/api/v1/admin/commission').set(auth(tk)).send({ percent: 5 }).expect(403);
        await t.http().put(`/api/v1/admin/commission/overrides/space/${spaceX}`).set(auth(tk)).send({ percent: 5 }).expect(403);
        await t.http().delete(`/api/v1/admin/commission/overrides/space/${spaceX}`).set(auth(tk)).expect(403);
        await t.http().get('/api/v1/admin/commission/history').set(auth(tk)).expect(403);
        await t.http().get('/api/v1/admin/earnings/overview').set(auth(tk)).expect(403);
      }
    });

    it('sets the platform percent and basis, lists overrides with names, audits and shows history', async () => {
      await setCommission({ percent: 12, basis: 'original_price' }).expect(200);
      await setCommission({ percent: 60 }).expect(400);
      await t.http().put(`/api/v1/admin/commission/overrides/space/${spaceX}`).set(auth(admin)).send({ percent: 7 }).expect(200);
      await t.http().put(`/api/v1/admin/commission/overrides/owner/${coach.id}`).set(auth(admin)).send({ percent: 9 }).expect(200);
      await t.http().put(`/api/v1/admin/commission/overrides/space/${new Types.ObjectId()}`).set(auth(admin)).send({ percent: 9 }).expect(404);
      await t.http().put(`/api/v1/admin/commission/overrides/owner/${alice.id}`).set(auth(admin)).send({ percent: 9 }).expect(404);
      await t.http().put(`/api/v1/admin/commission/overrides/space/${spaceX}`).set(auth(admin)).send({ percent: 101 }).expect(400);
      const g = await t.http().get('/api/v1/admin/commission').set(auth(admin)).expect(200);
      expect(g.body).toMatchObject({ percent: 12, basis: 'original_price' });
      expect(g.body.overrides).toHaveLength(2);
      expect(g.body.overrides.find((o: { scope: string }) => o.scope === 'space')).toMatchObject({ targetId: spaceX, targetName: 'سالن تاتامی A', percent: 7 });
      const h = await t.http().get('/api/v1/admin/commission/history').set(auth(admin)).expect(200);
      expect(h.body.length).toBeGreaterThanOrEqual(3);
      expect(await t.mongo.collection('audit_logs').countDocuments({ entity: 'commission' })).toBe(2);
    });

    it('overview totals gross, commission and payouts by date range', async () => {
      const a = await book(spaceX, '08:00');
      await book(spaceY, '08:00');
      const r = await book(spaceX, '10:00');
      await t.http().post(`/api/v1/bookings/owner/${r.id}/reject`).set(auth(manager.token)).send({ reason: 'بسته است' }).expect(200);
      await t.app.get(BookingsExpiryJob).run(await afterEnd(a.id));
      const o = await t.http().get('/api/v1/admin/earnings/overview').set(auth(admin)).expect(200);
      expect(o.body).toMatchObject({ gross: 600000, commission: 60000, ownerPayouts: 540000, ownerPending: 0, bookings: 2, voided: 1 });
      expect(o.body.byOwner).toHaveLength(2);
      const today = tehranDate();
      const inRange = await t.http().get(`/api/v1/admin/earnings/overview?from=${today}&to=${today}`).set(auth(admin)).expect(200);
      expect(inRange.body.gross).toBe(600000);
      const out = await t.http().get('/api/v1/admin/earnings/overview?from=2000-01-01&to=2000-01-02').set(auth(admin)).expect(200);
      expect(out.body).toMatchObject({ gross: 0, commission: 0, bookings: 0 });
    });
  });
});
