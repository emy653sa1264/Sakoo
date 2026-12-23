import { Types } from 'mongoose';
import { createTestApp, TestApp } from './test-app.js';
import { adminLogin } from './helpers.js';
import { auth, makeCoach, makeParent, makeStudent } from './training-helpers.js';
import { balance, fund, linkChild, oid, publish, register, world } from './competition-helpers.js';
import { CompetitionsJob } from '../src/competitions/competitions.job.js';
import { BookingsExpiryJob } from '../src/bookings/bookings.expiry.job.js';
import { addDays, tehranDate } from '../src/training/tehran.js';

const API = '/api/v1';

describe('revenue engine', () => {
  let t: TestApp;
  let admin: string;
  beforeAll(async () => { t = await createTestApp(); });
  afterAll(async () => { await t.close(); });
  beforeEach(async () => { await t.reset(); admin = (await adminLogin(t)).token; });

  /** A coach and a student whose link is old enough to earn a share. */
  const pair = async () => {
    const coach = await makeCoach(t, '09121900001', '4218');
    const student = await makeStudent(t, '09121900011', coach.id);
    await t.mongo.collection('coach_links').updateMany({}, { $set: { createdAt: new Date(0) } });
    return { coach, student };
  };
  const report = async (q = '') => (await t.http().get(`${API}/admin/revenue/report${q}`).set(auth(admin)).expect(200)).body;

  it('a competition of the platform pays the athlete\'s coach 15% once it is finished, and the admin wallet nothing', async () => {
    const { coach, student } = await pair();
    await fund(t, student.id, 200_000);
    const w = await world(t, admin);
    const id = await publish(w, {}, admin);
    await register(t, student.token, id).expect(201);
    const job = t.app.get(CompetitionsJob);
    const after = new Date(Date.now() + 40 * 86_400_000);
    await job.run(after);
    expect(await balance(t, coach.id)).toBe(0);
    await t.mongo.collection('competitions').updateOne({ _id: oid(id) }, { $set: { status: 'finished' } });
    await job.run(after);
    await job.run(after);
    expect(await balance(t, coach.id)).toBe(15_000);
    const boss = await t.mongo.collection('users').findOne({ 'roles.role': 'super_admin' });
    expect(await balance(t, String(boss!._id))).toBe(0);
    expect((await report()).rows).toEqual([{ service: 'competition', count: 1, gross: 100_000, coach: 15_000, judges: 0, others: 0, platform: 85_000 }]);
    const bi = (await t.http().get(`${API}/coach/analytics?months=1`).set(auth(coach.token)).expect(200)).body;
    expect(bi).toMatchObject({ total: 15_000, bySource: { clubs: 15_000 } });
    expect(bi.transactions[0]).toMatchObject({ gross: 100_000, platform: 85_000 });
  });

  it('a parents-section service is sold to parents only and pays the coach 85% as its own source', async () => {
    const { coach, student } = await pair();
    const parent = await makeParent(t, '09121900021');
    await fund(t, parent.id, 200_000);
    const c = (await t.http().post(`${API}/coach/courses`).set(auth(coach.token)).send({ title: 'تغذیهٔ کودک', price: 100_000, audience: 'parents', lessons: [{ title: 'یک', text: 'متن' }] }).expect(201)).body;
    await t.http().patch(`${API}/admin/courses/${c.id}`).set(auth(admin)).send({ status: 'published' }).expect(200);
    const seen = async (token: string) => (await t.http().get(`${API}/courses`).set(auth(token)).expect(200)).body.items.length;
    expect([await seen(student.token), await seen(parent.token)]).toEqual([0, 1]);
    await t.http().get(`${API}/courses/${c.id}`).set(auth(student.token)).expect(404);
    await t.http().post(`${API}/courses/${c.id}/buy`).set(auth(parent.token)).send({ payWith: 'wallet' }).expect(200);
    const bi = (await t.http().get(`${API}/coach/analytics?months=1`).set(auth(coach.token)).expect(200)).body;
    expect(bi.bySource).toMatchObject({ parents: 85_000, courses: 0 });
    expect((await report()).rows[0]).toMatchObject({ service: 'parents', platform: 15_000 });
    // Moving the course to another section later must not record the old sale again.
    await t.mongo.collection('courses').updateOne({ _id: oid(c.id) }, { $set: { audience: 'all' } });
    await t.http().post(`${API}/courses/${c.id}/buy`).set(auth(parent.token)).send({ payWith: 'wallet' }).expect(200);
    expect((await report()).total).toMatchObject({ count: 1, gross: 100_000 });
  });

  it('a league fee is charged once, split by the admin rule, and a parent mission is confirmed by the parent only', async () => {
    const { coach, student } = await pair();
    const parent = await makeParent(t, '09121900021');
    await t.http().patch(`${API}/admin/settings`).set(auth(admin)).send({ revenue: { leagueCoachPercent: 20 } }).expect(200);
    const mission = { kind: 'parent', title: 'همراهی والدین', target: 1 };
    const l = (await t.http().post(`${API}/admin/leagues`).set(auth(admin)).send({ title: 'لیگ دی', fee: 50_000, stages: [{ title: 'اول', missions: [mission] }] }).expect(201)).body;
    const join = () => t.http().post(`${API}/leagues/${l.id}/join`).set(auth(student.token));
    await join().expect(402);
    await fund(t, student.id, 80_000);
    await join().expect(200);
    await join().expect(200);
    expect([await balance(t, student.id), await balance(t, coach.id)]).toEqual([30_000, 10_000]);

    const waiting = async (role: string, token: string) => (await t.http().get(`${API}/${role}/leagues`).set(auth(token)).expect(200)).body.items;
    // No linked parent yet: the coach stands in.
    expect(await waiting('coach', coach.token)).toHaveLength(1);
    await linkChild(t, parent.id, student.id);
    expect(await waiting('coach', coach.token)).toHaveLength(0);
    const [p] = await waiting('parent', parent.token);
    const body = { entryId: p.entryId, stage: p.stage, mission: p.mission };
    await t.http().post(`${API}/coach/leagues/approve`).set(auth(coach.token)).send(body).expect(409);
    await t.http().post(`${API}/parent/leagues/approve`).set(auth(parent.token)).send(body).expect(200);
    expect((await t.http().get(`${API}/leagues`).set(auth(student.token)).expect(200)).body.items[0].me.stagesDone).toBe(1);
  });

  it('the report filters by date and is for the admin only', async () => {
    const { coach } = await pair();
    await t.http().get(`${API}/admin/revenue/report`).set(auth(coach.token)).expect(403);
    await t.http().get(`${API}/admin/revenue/report?from=2026-13-01`).set(auth(admin)).expect(400);
    const row = { refType: 'x', coach: 0, judges: 0, others: 0 };
    await t.mongo.collection('revenue_ledger').insertMany([
      { ...row, key: 'a', refId: 'a', service: 'store', gross: 100, platform: 100, createdAt: new Date(Date.now() - 10 * 86_400_000) },
      { ...row, key: 'b', refId: 'b', service: 'store', gross: 7, platform: 7, createdAt: new Date() },
    ]);
    expect((await report()).total.gross).toBe(107);
    expect((await report(`?from=${tehranDate()}`)).total.gross).toBe(7);
  });

  it('judges, coach and beneficiaries together may not pass 100% of a club fee', async () => {
    await t.http().patch(`${API}/admin/settings`).set(auth(admin)).send({ revenue: { clubJudgesPercent: 95 } }).expect(400);
    await t.http().patch(`${API}/admin/settings`).set(auth(admin)).send({ revenue: { clubJudgesPercent: 90 } }).expect(200);
  });

  it('a challenge that can no longer be finished takes no money', async () => {
    const { student } = await pair();
    await fund(t, student.id, 50_000);
    const today = tehranDate();
    const make = async (target: number) =>
      (await t.http().post(`${API}/admin/challenges`).set(auth(admin)).send({ title: 'چالش', fee: 10_000, startDate: addDays(today, -5), endDate: addDays(today, 1), target }).expect(201)).body.id;
    await t.http().post(`${API}/challenges/${await make(3)}/join`).set(auth(student.token)).expect(409);
    await t.http().post(`${API}/challenges/${await make(2)}/join`).set(auth(student.token)).expect(200);
    expect(await balance(t, student.id)).toBe(40_000);
  });

  it('a join interrupted after the payment is completed later, even when the challenge or league has closed', async () => {
    const { student } = await pair();
    await fund(t, student.id, 50_000);
    const today = tehranDate();
    const c = (await t.http().post(`${API}/admin/challenges`).set(auth(admin)).send({ title: 'چالش', fee: 10_000, startDate: today, endDate: today, target: 1 }).expect(201)).body;
    const l = (await t.http().post(`${API}/admin/leagues`).set(auth(admin)).send({ title: 'لیگ', fee: 5_000, stages: [{ title: 'اول', missions: [{ kind: 'coach', title: 'ارزیابی', target: 1 }] }] }).expect(201)).body;
    const urls = [`challenges/${c.id}`, `leagues/${l.id}`];
    for (const u of urls) await t.http().post(`${API}/${u}/join`).set(auth(student.token)).expect(200);
    await t.mongo.collection('challenge_entries').deleteMany({});
    await t.mongo.collection('league_entries').deleteMany({});
    for (const u of urls) await t.http().patch(`${API}/admin/${u}`).set(auth(admin)).send({ active: false }).expect(200);
    for (const u of urls) await t.http().post(`${API}/${u}/join`).set(auth(student.token)).expect(200);
    expect(await balance(t, student.id)).toBe(35_000);
    expect(await t.mongo.collection('challenge_entries').countDocuments({ paid: true })).toBe(1);
    expect(await t.mongo.collection('league_entries').countDocuments({})).toBe(1);
  });

  it('the job finishes a booking refund that a crash interrupted, once', async () => {
    const { student } = await pair();
    const b = { _id: new Types.ObjectId(), customerId: oid(student.id), ownerId: new Types.ObjectId(), spaceId: new Types.ObjectId(), spaceName: 'سالن', customerName: 'x', date: tehranDate(), start: '10:00', end: '11:00', durationMinutes: 60, startsAt: new Date(), endsAt: new Date(), price: { originalPrice: 70_000, clubDiscount: 0, couponDiscount: 0, totalDiscount: 0, finalPayable: 70_000 }, status: 'cancelled', paymentStatus: 'paid', refundAmount: 70_000, paidAt: new Date() };
    await t.mongo.collection('bookings').insertOne(b);
    const job = t.app.get(BookingsExpiryJob);
    await job.run();
    await job.run();
    expect(await balance(t, student.id)).toBe(70_000);
    expect((await t.mongo.collection('bookings').findOne({ _id: b._id }))!.paymentStatus).toBe('refunded');
  });
});
