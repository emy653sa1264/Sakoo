import { Types } from 'mongoose';
import { createTestApp, TestApp } from './test-app.js';
import { adminLogin } from './helpers.js';
import { makeCoach, makeStudent, classBody, auth } from './training-helpers.js';
import { CoachFinanceService } from '../src/finance/finance.service.js';
import { CoachDashboardService } from '../src/training/dashboard.service.js';
import { periodOf } from '../src/tuition/tuition.schema.js';
import { addDays, jalaliMonthStart, tehranDate, tehranInstant } from '../src/training/tehran.js';

/** p5 integration: the admin «روز سررسید شهریه» (p16) drives the tuition due day used by finance (p14), dashboard and /tuition. */
describe('tuition due day comes from admin settings', () => {
  let t: TestApp;
  let admin: string;
  let coach: { id: string; token: string };
  let sara: { id: string; token: string };
  let classId: string;

  beforeAll(async () => { t = await createTestApp(); });
  afterAll(async () => { await t.close(); });
  beforeEach(async () => {
    await t.reset();
    admin = (await adminLogin(t)).token;
    coach = await makeCoach(t, '09121600001', '4218');
    sara = await makeStudent(t, '09121600011', coach.id);
    classId = (await t.http().post('/api/v1/coach/classes').set(auth(coach.token)).send(classBody({ feeToman: 500_000 })).expect(201)).body.id;
    await t.http().post(`/api/v1/coach/classes/${classId}/students`).set(auth(coach.token)).send({ studentIds: [sara.id] }).expect(200);
    await t.mongo.collection('training_classes').updateOne({ _id: new Types.ObjectId(classId) }, { $set: { createdAt: new Date(Date.now() - 120 * 86_400_000) } });
  });

  const setDay = (day: number) => t.http().patch('/api/v1/admin/settings').set(auth(admin)).send({ tuitionDueDay: day }).expect(200);

  it('defaults to the existing rule (day 10) everywhere', async () => {
    expect((await t.http().get('/api/v1/admin/settings').set(auth(admin)).expect(200)).body.tuitionDueDay).toBe(10);
    expect((await t.http().get('/api/v1/coach/finance').set(auth(coach.token)).expect(200)).body.summary.dueDay).toBe(10);
    const rows = (await t.http().get('/api/v1/tuition').set(auth(sara.token)).expect(200)).body;
    expect(rows.length).toBeGreaterThan(0);
    expect(rows.every((r: { dueDay: number }) => r.dueDay === 10)).toBe(true);
  });

  it('a changed due day is reported by /coach/finance and /tuition', async () => {
    await setDay(3);
    expect((await t.http().get('/api/v1/coach/finance').set(auth(coach.token)).expect(200)).body.summary.dueDay).toBe(3);
    const rows = (await t.http().get('/api/v1/tuition').set(auth(sara.token)).expect(200)).body;
    expect(rows.every((r: { dueDay: number }) => r.dueDay === 3)).toBe(true);
  });

  it('overdue status follows the configured due day', async () => {
    const svc = t.app.get(CoachFinanceService);
    const monthStart = jalaliMonthStart(tehranDate());
    const at = tehranInstant(addDays(monthStart, 4), '12:00'); // day 5 of the month
    const curStatus = async () =>
      (await svc.overview(new Types.ObjectId(coach.id), undefined, at)).unpaid.find((r) => r.period === periodOf(monthStart))!.status;
    expect(await curStatus()).toBe('due'); // default day 10
    await setDay(3);
    expect(await curStatus()).toBe('overdue');
  });

  it('the coach dashboard counts overdue fees with the configured due day', async () => {
    const svc = t.app.get(CoachDashboardService);
    const at = tehranInstant(addDays(jalaliMonthStart(tehranDate()), 4), '12:00'); // day 5 of the month
    const overdue = async () => (await svc.build({ _id: new Types.ObjectId(coach.id) }, at)).stats.overdueTuition;
    expect(await overdue()).toEqual({ estimated: false, students: 1, toman: 500_000 }); // previous month only
    await setDay(3);
    expect(await overdue()).toEqual({ estimated: false, students: 1, toman: 1_000_000 }); // current month too
  });
});
