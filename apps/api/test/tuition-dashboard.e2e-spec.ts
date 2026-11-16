import { Types } from 'mongoose';
import { createTestApp, TestApp } from './test-app.js';
import { makeCoach, makeStudent, classBody, auth } from './training-helpers.js';
import { WalletService } from '../src/wallet/wallet.service.js';
import { CoachDashboardService } from '../src/training/dashboard.service.js';
import { addDays, jalaliMonthStart, tehranDate, tehranInstant } from '../src/training/tehran.js';

type U = { id: string; token: string };

describe('coach dashboard: real tuition revenue and overdue fees', () => {
  let t: TestApp;
  let coach: U;
  let students: U[];
  let classId: string;
  const FEE = 1_000_000;
  beforeAll(async () => { t = await createTestApp(); });
  afterAll(async () => { await t.close(); });
  beforeEach(async () => {
    await t.reset();
    coach = await makeCoach(t, '09121400001', '4218');
    students = [
      await makeStudent(t, '09121400011', coach.id),
      await makeStudent(t, '09121400012', coach.id, 'امیرعلی', 'کاظمی'),
      await makeStudent(t, '09121400013', coach.id, 'محمد', 'صادقی'),
    ];
    classId = (await t.http().post('/api/v1/coach/classes').set(auth(coach.token)).send(classBody({ feeToman: FEE })).expect(201)).body.id;
    await t.http().post(`/api/v1/coach/classes/${classId}/students`).set(auth(coach.token)).send({ studentIds: students.map((s) => s.id) }).expect(200);
    // The class has existed for a few months.
    await t.mongo.collection('training_classes').updateOne({ _id: new Types.ObjectId(classId) }, { $set: { createdAt: new Date(Date.now() - 120 * 86_400_000) } });
  });

  it('revenue comes from real tuition transfers (estimated:false) once the coach has any', async () => {
    const sara = students[0];
    await t.app.get(WalletService).credit(sara.id, FEE, { kind: 'adjustment', description: 'test', idempotencyKey: 'fund-sara' });
    await t.http().post('/api/v1/tuition/pay').set(auth(sara.token)).send({ classId, payWith: 'wallet' }).expect(201);
    const b = (await t.http().get('/api/v1/coach/dashboard').set(auth(coach.token)).expect(200)).body;
    expect(b.stats.revenue).toMatchObject({ estimated: false, toman: FEE });
    expect(b.revenueMonthly).toHaveLength(6);
    expect(b.revenueMonthly.at(-1).toman).toBe(FEE);
    expect(b.revenueMonthly.at(-2).toman).toBe(0);
  });

  it('overdueTuition: unpaid fees of enrolled students after day 10 of the month (current and previous month)', async () => {
    const sara = students[0];
    await t.app.get(WalletService).credit(sara.id, FEE, { kind: 'adjustment', description: 'test', idempotencyKey: 'fund-sara' });
    await t.http().post('/api/v1/tuition/pay').set(auth(sara.token)).send({ classId, payWith: 'wallet' }).expect(201);
    const svc = t.app.get(CoachDashboardService);
    const monthStart = jalaliMonthStart(tehranDate());
    const coachRef = { _id: new Types.ObjectId(coach.id) };

    // Day 16: previous month unpaid for all 3, current month unpaid for 2 (سارا paid).
    const late = await svc.build(coachRef, tehranInstant(addDays(monthStart, 15), '12:00'));
    expect(late.stats.overdueTuition).toEqual({ estimated: false, students: 3, toman: 5 * FEE });

    // Day 5: the current month is not due yet; only the previous month counts.
    const early = await svc.build(coachRef, tehranInstant(addDays(monthStart, 4), '12:00'));
    expect(early.stats.overdueTuition).toEqual({ estimated: false, students: 3, toman: 3 * FEE });
  });

  it('a class created this month owes nothing for the previous month', async () => {
    await t.mongo.collection('training_classes').updateOne({ _id: new Types.ObjectId(classId) }, { $set: { createdAt: tehranInstant(jalaliMonthStart(tehranDate()), '08:00') } });
    const svc = t.app.get(CoachDashboardService);
    const b = await svc.build({ _id: new Types.ObjectId(coach.id) }, tehranInstant(addDays(jalaliMonthStart(tehranDate()), 15), '12:00'));
    expect(b.stats.overdueTuition).toEqual({ estimated: false, students: 3, toman: 3 * FEE });
  });
});
