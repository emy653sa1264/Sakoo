import { Types } from 'mongoose';
import { createTestApp, TestApp } from './test-app.js';
import { adminLogin, auth, createUser, login } from './helpers.js';
import { approvedUser, clubManagerInput, coachRegistration, makeClub, spaceBody } from './space-helpers.js';
import { WalletService } from '../src/wallet/wallet.service.js';
import { addDays, tehranDate, weekdayOf } from '../src/training/tehran.js';
import { eventually } from './training-helpers.js';

const nextSaturday = () => {
  let d = addDays(tehranDate(), 7);
  while (weekdayOf(d) !== 0) d = addDays(d, 1);
  return d;
};
const ALL_WEEK = [0, 1, 2, 3, 4, 5, 6].map((day) => ({ day, start: '08:00', end: '20:00' }));

describe('bookings: owner and admin management', () => {
  let t: TestApp;
  let admin: string;
  let manager: string;
  let coach: string;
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
    manager = (await approvedUser(t, admin, '09121000001', clubManagerInput(t))).token;
    await makeClub(t, manager);
    coach = (await approvedUser(t, admin, '09121000002', coachRegistration(t))).token;
    spaceX = await publish(manager);
    spaceY = await publish(coach);
    const u = await createUser(t, '09121800001');
    alice = { token: (await login(t, '09121800001')).token, id: u.id as string };
    await t.app.get(WalletService).credit(alice.id, 5_000_000, { kind: 'adjustment', description: 'شارژ', idempotencyKey: 'fund-alice' });
  });

  async function publish(owner: string) {
    const r = await t.http().post('/api/v1/spaces/mine').set(auth(owner)).send(await spaceBody(t, owner, { schedule: ALL_WEEK })).expect(201);
    await t.http().post(`/api/v1/admin/spaces/${r.body.id}/approve`).set(auth(admin)).expect(200);
    return r.body.id as string;
  }
  const book = async (spaceId: string, start = '18:00', units = 1) =>
    (await t.http().post('/api/v1/bookings').set(auth(alice.token)).send({ spaceId, date: sat, start, units, payWith: 'wallet' }).expect(201)).body as { id: string; status: string };
  const confirmOn = () => t.http().patch('/api/v1/admin/settings').set(auth(admin)).send({ spaces: { ownerConfirmation: true } }).expect(200);
  const balance = () => t.app.get(WalletService).balance(alice.id);
  const keys = () => t.mongo.collection('booking_slots').countDocuments({});
  const stored = (id: string) => t.mongo.collection('bookings').findOne({ _id: new Types.ObjectId(id) });
  const audits = (action: string) => t.mongo.collection('audit_logs').countDocuments({ action, entity: 'booking' });
  const ownerPost = (tk: string, id: string, action: string, body: object = {}) => t.http().post(`/api/v1/bookings/owner/${id}/${action}`).set(auth(tk)).send(body);

  it('an owner sees only the bookings of their own spaces', async () => {
    await book(spaceX);
    await book(spaceY);
    const mine = await t.http().get('/api/v1/bookings/owner').set(auth(manager)).expect(200);
    expect(mine.body.items.map((b: { spaceId: string }) => b.spaceId)).toEqual([spaceX]);
    const theirs = await t.http().get('/api/v1/bookings/owner').set(auth(coach)).expect(200);
    expect(theirs.body.items.map((b: { spaceId: string }) => b.spaceId)).toEqual([spaceY]);
    const filtered = await t.http().get(`/api/v1/bookings/owner?spaceId=${spaceY}`).set(auth(manager)).expect(200);
    expect(filtered.body.items).toHaveLength(0);
    const byStatus = await t.http().get('/api/v1/bookings/owner?status=confirmed').set(auth(manager)).expect(200);
    expect(byStatus.body.items).toHaveLength(1);
    await t.http().get('/api/v1/bookings/owner?status=bogus').set(auth(manager)).expect(400);
  });

  it('unpaid holds are not shown to owners', async () => {
    await t.http().post('/api/v1/bookings').set(auth(alice.token)).send({ spaceId: spaceX, date: sat, start: '10:00', units: 1, payWith: 'gateway' }).expect(201);
    expect((await t.http().get('/api/v1/bookings/owner').set(auth(manager)).expect(200)).body.items).toHaveLength(0);
  });

  it('confirm moves a pending paid booking to confirmed and tells the customer', async () => {
    await confirmOn();
    const b = await book(spaceX);
    expect(b.status).toBe('pending');
    const r = await ownerPost(manager, b.id, 'confirm').expect(200);
    expect(r.body).toMatchObject({ status: 'confirmed', paymentStatus: 'paid' });
    // Sent in the background after the response.
    await eventually(async () => expect(await t.mongo.collection('notifications').countDocuments({ userId: new Types.ObjectId(alice.id), type: 'booking_confirmed' })).toBe(1));
    expect(await audits('booking.confirm')).toBe(1);
    await ownerPost(manager, b.id, 'confirm').expect(409);
    expect(await audits('booking.confirm')).toBe(1);
  });

  it('confirming an already confirmed booking is 409', async () => {
    const b = await book(spaceX);
    expect(b.status).toBe('confirmed');
    await ownerPost(manager, b.id, 'confirm').expect(409);
  });

  it('reject refunds in full, frees the slot and records the reason', async () => {
    await confirmOn();
    const b = await book(spaceX, '18:00', 2);
    expect(await balance()).toBe(4_400_000);
    await ownerPost(manager, b.id, 'reject', {}).expect(400);
    const r = await ownerPost(manager, b.id, 'reject', { reason: 'سالن در دسترس نیست' }).expect(200);
    expect(r.body).toMatchObject({ status: 'rejected', paymentStatus: 'refunded', refundAmount: 600000, rejectionReason: 'سالن در دسترس نیست' });
    expect(await balance()).toBe(5_000_000);
    expect(await keys()).toBe(0);
    expect(await audits('booking.reject')).toBe(1);
    expect(await t.mongo.collection('notifications').countDocuments({ userId: new Types.ObjectId(alice.id), type: 'booking_rejected' })).toBe(1);
    await ownerPost(manager, b.id, 'reject', { reason: 'دوباره' }).expect(409);
    expect(await balance()).toBe(5_000_000);
    await book(spaceX, '18:00', 2);
  });

  it('an owner cancelling a confirmed booking inside the customer free-cancel window still refunds in full', async () => {
    await t.http().patch('/api/v1/admin/settings').set(auth(admin)).send({ spaces: { freeCancelHours: 720 } }).expect(200);
    const b = await book(spaceX);
    await ownerPost(manager, b.id, 'reject', { reason: 'خرابی تجهیزات' }).expect(200);
    expect(await balance()).toBe(5_000_000);
  });

  it('another owner gets 404 and nothing changes', async () => {
    await confirmOn();
    const b = await book(spaceX);
    await ownerPost(coach, b.id, 'confirm').expect(404);
    await ownerPost(coach, b.id, 'reject', { reason: 'تلاش غیرمجاز' }).expect(404);
    await ownerPost(manager, 'bad-id', 'confirm').expect(404);
    expect((await stored(b.id))!.status).toBe('pending');
    expect(await balance()).toBe(4_700_000);
    expect(await audits('booking.reject')).toBe(0);
  });

  it('students and anonymous users cannot use the owner routes', async () => {
    const b = await book(spaceX);
    await t.http().get('/api/v1/bookings/owner').set(auth(alice.token)).expect(403);
    await ownerPost(alice.token, b.id, 'confirm').expect(403);
    await ownerPost(alice.token, b.id, 'reject', { reason: 'xxx' }).expect(403);
    await t.http().get('/api/v1/bookings/owner').expect(401);
  });

  it('admin lists and searches bookings', async () => {
    await book(spaceX);
    await book(spaceY);
    const all = await t.http().get('/api/v1/admin/bookings').set(auth(admin)).expect(200);
    expect(all.body).toMatchObject({ total: 2, page: 1 });
    const q = await t.http().get(`/api/v1/admin/bookings?q=${encodeURIComponent('سالن')}&status=confirmed`).set(auth(admin)).expect(200);
    expect(q.body.items).toHaveLength(2);
    expect((await t.http().get('/api/v1/admin/bookings?q=zzz').set(auth(admin)).expect(200)).body.items).toHaveLength(0);
    await t.http().get('/api/v1/admin/bookings').set(auth(manager)).expect(403);
    await t.http().get('/api/v1/admin/bookings').set(auth(alice.token)).expect(403);
  });

  it('admin cancel refunds in full, frees the slot and is audited', async () => {
    await t.http().patch('/api/v1/admin/settings').set(auth(admin)).send({ spaces: { freeCancelHours: 720 } }).expect(200);
    const b = await book(spaceX);
    expect(await balance()).toBe(4_700_000);
    const r = await t.http().post(`/api/v1/admin/bookings/${b.id}/cancel`).set(auth(admin)).send({ reason: 'شکایت' }).expect(200);
    expect(r.body).toMatchObject({ status: 'cancelled', paymentStatus: 'refunded', refundAmount: 300000 });
    expect(await balance()).toBe(5_000_000);
    expect(await keys()).toBe(0);
    expect(await audits('booking.admin_cancel')).toBe(1);
    await t.http().post(`/api/v1/admin/bookings/${b.id}/cancel`).set(auth(admin)).send({}).expect(409);
    await t.http().post(`/api/v1/admin/bookings/${b.id}/cancel`).set(auth(manager)).send({}).expect(403);
    await t.http().post(`/api/v1/admin/bookings/${new Types.ObjectId()}/cancel`).set(auth(admin)).send({}).expect(404);
    expect(await balance()).toBe(5_000_000);
  });
});
