import { Types } from 'mongoose';
import { createTestApp, TestApp } from './test-app.js';
import { adminLogin, auth, createUser, newUser } from './helpers.js';

const d = (iso: string) => new Date(iso);

describe('admin reports', () => {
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

  const get = (q = '', token = admin) => t.http().get(`/api/v1/admin/reports${q}`).set(auth(token));

  it('is super-admin only', async () => {
    const user = await newUser(t, '09120000601');
    await get('', user).expect(403);
    await t.http().get('/api/v1/admin/reports').expect(401);
  });

  it('validates the date range', async () => {
    await get('?from=2026-13-01&to=2026-11-01').expect(400);
    await get('?from=2026-11-10&to=2026-11-01').expect(400);
    await get('?from=2022-01-01&to=2026-11-01').expect(400);
  });

  it('accepts a month count ending at `to`', async () => {
    const r = await get('?months=3&to=2026-11-21').expect(200);
    expect(r.body.from).toBe('2026-08-23');
    expect(r.body.series.map((s: any) => s.key)).toEqual(['1405-06', '1405-07', '1405-08']);
    await get('?months=0').expect(400);
    await get('?months=25').expect(400);
  });

  it('defaults to the last six Jalali months', async () => {
    const r = await get().expect(200);
    expect(r.body.series).toHaveLength(6);
    expect(r.body.series[5].key).toBe(r.body.series[5].key);
    expect(r.body.from < r.body.to).toBe(true);
  });

  it('sums platform activity per Jalali month', async () => {
    const uid = new Types.ObjectId();
    const db = t.mongo;
    const app = (role: string, status: string, at: string) => ({
      userId: uid, role, status, open: false, trackingCode: `T${Math.random()}`, data: {}, searchName: 'x', items: [], history: [],
      submittedAt: d(at), createdAt: d(at), updatedAt: d(at),
    });
    await db.collection('applications').insertMany([
      app('coach', 'approved', '2026-10-01T10:00:00Z'), // Mehr 1405
      app('student', 'pending', '2026-11-01T10:00:00Z'), // Aban 1405
      app('student', 'rejected', '2026-11-02T10:00:00Z'),
      app('coach', 'approved', '2026-08-01T10:00:00Z'), // out of range
    ]);
    await db.collection('tuition_payments').insertMany([
      { classId: uid, coachId: uid, studentId: uid, period: '1405-08', amount: 300_000, status: 'paid', paidAt: d('2026-11-02T08:00:00Z') },
      { classId: uid, coachId: uid, studentId: uid, period: '1405-07', amount: 999_000, status: 'pending' },
    ]);
    await db.collection('orders').insertMany([
      { number: 'A1', userId: uid, total: 200_000, status: 'paid', paidAt: d('2026-10-05T08:00:00Z'), createdAt: d('2026-10-05T08:00:00Z') },
      { number: 'A2', userId: uid, total: 500_000, status: 'cancelled', createdAt: d('2026-10-06T08:00:00Z') },
    ]);
    await db.collection('wallet_entries').insertMany([
      { userId: uid, seq: 1, amount: 100_000, balanceAfter: 100_000, kind: 'topup', description: 'x', idempotencyKey: 'a', createdAt: d('2026-11-03T08:00:00Z') },
      { userId: uid, seq: 2, amount: 5_000, balanceAfter: 105_000, kind: 'adjustment', description: 'x', idempotencyKey: 'b', createdAt: d('2026-11-03T09:00:00Z') },
      // The coach's credit for the paid fee above (the report counts these, like the coach finance page).
      { userId: uid, seq: 3, amount: 300_000, balanceAfter: 405_000, kind: 'tuition_income', description: 'x', idempotencyKey: 'c', createdAt: d('2026-11-02T08:00:00Z') },
    ]);
    await db.collection('withdrawals').insertMany([
      { userId: uid, amount: 60_000, sheba: 'x', accountHolder: 'x', status: 'approved', createdAt: d('2026-11-04T08:00:00Z'), decidedAt: d('2026-11-04T09:00:00Z') },
      { userId: uid, amount: 70_000, sheba: 'x', accountHolder: 'x', status: 'pending', createdAt: d('2026-11-04T08:00:00Z') },
    ]);
    await db.collection('clubmemberships').insertOne({ userId: uid, clubId: uid, status: 'registered', createdAt: d('2026-10-10T08:00:00Z') });
    await db.collection('certificates').insertOne({ code: 'SK-1', userId: uid, issuedAt: d('2026-11-05T08:00:00Z') });
    // Keep the seeded super admin (created and signed in "now") out of the range.
    await db.collection('users').updateMany({}, { $set: { createdAt: d('2020-01-01T00:00:00Z'), lastLoginAt: d('2020-01-01T00:00:00Z') } });
    const u = await createUser(t, '09120000602');
    await db.collection('users').updateOne({ _id: u._id }, { $set: { createdAt: d('2026-10-20T08:00:00Z'), lastLoginAt: d('2026-11-06T08:00:00Z') } });
    await db.collection('login_days').deleteMany({}); // drop today's admin sign-in, which falls inside the range
    await db.collection('login_days').insertOne({ userId: u._id, day: '2026-11-06' });

    const r = await get('?from=2026-09-23&to=2026-11-21').expect(200);
    const b = r.body;
    expect(b.totals.registrations).toMatchObject({
      total: 3,
      byRole: { coach: 1, student: 2 },
      byStatus: { approved: 1, pending: 1, rejected: 1 },
    });
    expect(b.totals.registrations.byRoleStatus.student).toMatchObject({ pending: 1, rejected: 1 });
    expect(b.totals.tuition).toEqual({ count: 1, amount: 300_000 });
    expect(b.totals.shop).toEqual({ count: 1, amount: 200_000 });
    expect(b.totals.topups).toEqual({ count: 1, amount: 100_000 });
    expect(b.totals.withdrawalsRequested).toEqual({ count: 2, amount: 130_000 });
    expect(b.totals.withdrawalsPaid).toEqual({ count: 1, amount: 60_000 });
    expect(b.totals.memberships).toBe(1);
    expect(b.totals.certificates).toBe(1);
    expect(b.totals.newUsers).toBe(1);
    expect(b.totals.activeUsers).toBe(1);

    expect(b.series.map((s: any) => s.key)).toEqual(['1405-07', '1405-08']);
    const [mehr, aban] = b.series;
    expect(mehr).toMatchObject({ label: 'مهر ۱۴۰۵', registrations: 1, shop: 200_000, memberships: 1, newUsers: 1, tuition: 0 });
    expect(aban).toMatchObject({ registrations: 2, tuition: 300_000, topups: 100_000, withdrawalsPaid: 60_000, certificates: 1 });
  });
});
