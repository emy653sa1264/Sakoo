import { Types } from 'mongoose';
import { createTestApp, TestApp } from './test-app.js';
import { makeCoach, makeStudent, makeParent, classBody, auth, eventually } from './training-helpers.js';
import { WalletService } from '../src/wallet/wallet.service.js';
import { CoachFinanceService } from '../src/finance/finance.service.js';
import { periodOf } from '../src/tuition/tuition.schema.js';
import { addDays, jalaliMonthStart, tehranDate, tehranInstant } from '../src/training/tehran.js';

type U = { id: string; token: string };
type Row = { classId: string; studentId: string; period: string; status: string; studentName: string; amount: number; remindedAt?: string };

describe('coach finance + payment reminders', () => {
  let t: TestApp;
  let coach: U;
  let other: U;
  let sara: U;
  let amir: U;
  let parent: U;
  let classId: string;
  const FEE = 1_000_000;
  const today = () => tehranDate();
  const prev = () => periodOf(today(), 1);
  const cur = () => periodOf(today());

  beforeAll(async () => { t = await createTestApp(); });
  afterAll(async () => { await t.close(); });
  beforeEach(async () => {
    await t.reset();
    coach = await makeCoach(t, '09121500001', '4218');
    other = await makeCoach(t, '09121500002', '5218', 'مهدی', 'کریمی');
    sara = await makeStudent(t, '09121500011', coach.id);
    amir = await makeStudent(t, '09121500012', coach.id, 'امیرعلی', 'کاظمی');
    parent = await makeParent(t, '09121500021');
    await t.mongo.collection('parent_links').insertOne({ parentId: new Types.ObjectId(parent.id), studentId: new Types.ObjectId(sara.id), createdAt: new Date() });
    classId = (await t.http().post('/api/v1/coach/classes').set(auth(coach.token)).send(classBody({ feeToman: FEE })).expect(201)).body.id;
    await t.http().post(`/api/v1/coach/classes/${classId}/students`).set(auth(coach.token)).send({ studentIds: [sara.id, amir.id] }).expect(200);
    await t.mongo.collection('training_classes').updateOne({ _id: new Types.ObjectId(classId) }, { $set: { createdAt: new Date(Date.now() - 120 * 86_400_000) } });
  });

  const payAsSara = async () => {
    await t.app.get(WalletService).credit(sara.id, FEE, { kind: 'adjustment', description: 'test', idempotencyKey: 'fund-sara' });
    await t.http().post('/api/v1/tuition/pay').set(auth(sara.token)).send({ classId, payWith: 'wallet' }).expect(201);
  };
  const remind = (token: string, body: Record<string, unknown>) => t.http().post('/api/v1/coach/finance/reminders').set(auth(token)).send(body);

  describe('GET /coach/finance', () => {
    it('returns month totals, per-class breakdown, unpaid list and recent transactions', async () => {
      await payAsSara();
      const b = (await t.http().get('/api/v1/coach/finance').set(auth(coach.token)).expect(200)).body;
      expect(b.months).toHaveLength(12);
      expect(b.months.at(-1)).toMatchObject({ period: cur(), toman: FEE });
      expect(b.summary).toMatchObject({ period: cur(), received: FEE, expected: 2 * FEE, current: true });
      expect(b.classes).toEqual([
        expect.objectContaining({ classId, title: classBody().title, feeToman: FEE, enrolled: 2, paidCount: 1, unpaidCount: 1, received: FEE }),
      ]);
      // previous month: both unpaid; current month: only امیرعلی
      const keys = b.unpaid.map((r: Row) => `${r.studentName}:${r.period}`).sort();
      expect(keys).toEqual([`امیرعلی کاظمی:${cur()}`, `امیرعلی کاظمی:${prev()}`, `سارا محمدی:${prev()}`].sort());
      expect(b.unpaid.find((r: Row) => r.period === prev()).status).toBe('overdue');
      expect(b.unpaid[0].amount).toBe(FEE);
      expect(b.recent).toHaveLength(1);
      expect(b.recent[0]).toMatchObject({ amount: FEE, kind: 'tuition_income' });
    });

    it('shows a previous month and rejects a month outside the last 12', async () => {
      const b = (await t.http().get(`/api/v1/coach/finance?period=${prev()}`).set(auth(coach.token)).expect(200)).body;
      expect(b.summary).toMatchObject({ period: prev(), received: 0, current: false });
      expect(b.classes[0]).toMatchObject({ paidCount: 0, unpaidCount: 2 });
      await t.http().get('/api/v1/coach/finance?period=1390-01').set(auth(coach.token)).expect(400);
      await t.http().get('/api/v1/coach/finance?period=abc').set(auth(coach.token)).expect(400);
    });

    it('status is due before day 10 and overdue after it; outstanding and overdue students follow', async () => {
      const svc = t.app.get(CoachFinanceService);
      const monthStart = jalaliMonthStart(today());
      const early = await svc.overview(new Types.ObjectId(coach.id), undefined, tehranInstant(addDays(monthStart, 4), '12:00'));
      const curRows = early.unpaid.filter((r) => r.period === periodOf(monthStart));
      expect(curRows.every((r) => r.status === 'due')).toBe(true);
      expect(early.summary.outstanding).toBe(4 * FEE);
      expect(early.summary.overdueStudents).toBe(2);
    });

    it('only coaches may read it; another coach sees only their own (empty) data', async () => {
      await t.http().get('/api/v1/coach/finance').set(auth(sara.token)).expect(403);
      await t.http().get('/api/v1/coach/finance').set(auth(parent.token)).expect(403);
      await t.http().get('/api/v1/coach/finance').expect(401);
      const b = (await t.http().get('/api/v1/coach/finance').set(auth(other.token)).expect(200)).body;
      expect(b.classes).toEqual([]);
      expect(b.unpaid).toEqual([]);
    });
  });

  describe('POST /coach/finance/reminders', () => {
    it('one reminder notifies the student and linked parents, sends SMS, and is limited to once per 24 h', async () => {
      const r = await remind(coach.token, { classId, studentId: sara.id, period: prev() }).expect(201);
      expect(r.body).toEqual({ sent: 1, skipped: 0 });
      for (const u of [sara, parent]) {
        await eventually(async () => {
          const n = (await t.http().get('/api/v1/notifications').set(auth(u.token)).expect(200)).body.items;
          const rem = n.filter((x: { type: string }) => x.type === 'tuition_reminder');
          expect(rem).toHaveLength(1);
          expect(rem[0]).toMatchObject({ title: 'یادآور پرداخت شهریه', link: '/payments', data: { studentId: sara.id, classId, period: prev() } });
        });
      }
      const amirN = (await t.http().get('/api/v1/notifications').set(auth(amir.token)).expect(200)).body.items;
      expect(amirN.filter((x: { type: string }) => x.type === 'tuition_reminder')).toHaveLength(0);
      await eventually(async () => {
        expect(await t.redis.get('dev:last-sms:09121500011')).toContain('شهریه');
        expect(await t.redis.get('dev:last-sms:09121500021')).toContain('شهریه');
      });

      const again = await remind(coach.token, { classId, studentId: sara.id, period: prev() }).expect(409);
      expect(again.body.code).toBe('REMINDER_TOO_SOON');
      const b = (await t.http().get('/api/v1/coach/finance').set(auth(coach.token)).expect(200)).body;
      expect(b.unpaid.find((x: Row) => x.studentId === sara.id && x.period === prev()).remindedAt).toBeTruthy();

      // 25 hours later it may be sent again
      await t.mongo.collection('tuition_reminders').updateMany({}, { $set: { sentAt: new Date(Date.now() - 25 * 3_600_000) } });
      await remind(coach.token, { classId, studentId: sara.id, period: prev() }).expect(201);
    });

    it('all at once reminds every overdue fee and counts the rate-limited ones as skipped', async () => {
      await payAsSara();
      await remind(coach.token, { classId, studentId: amir.id, period: prev() }).expect(201);
      const svc = t.app.get(CoachFinanceService);
      const overdueNow = (await svc.overview(new Types.ObjectId(coach.id))).unpaid.filter((r) => r.status === 'overdue').length;
      const r = await remind(coach.token, { all: true }).expect(201);
      expect(r.body).toEqual({ sent: overdueNow - 1, skipped: 1 });
      const again = await remind(coach.token, { all: true }).expect(201);
      expect(again.body).toEqual({ sent: 0, skipped: overdueNow });
    });

    it('all at once sends one notification per student, listing every overdue fee', async () => {
      const svc = t.app.get(CoachFinanceService);
      const day16 = tehranInstant(addDays(jalaliMonthStart(today()), 15), '12:00');
      const r = await svc.remind(new Types.ObjectId(coach.id), { all: true }, day16);
      expect(r).toEqual({ sent: 4, skipped: 0 });
      const n = (await t.http().get('/api/v1/notifications').set(auth(sara.token)).expect(200)).body.items;
      const rem = n.filter((x: { type: string }) => x.type === 'tuition_reminder');
      expect(rem).toHaveLength(1);
      expect(rem[0].body).toContain('۲ شهریهٔ پرداخت‌نشده');
      expect(rem[0].data).toMatchObject({ studentId: sara.id, count: 2 });
    });

    it('refuses paid fees, wrong periods and invalid bodies', async () => {
      await payAsSara();
      await remind(coach.token, { classId, studentId: sara.id, period: cur() }).expect(409);
      await remind(coach.token, { classId, studentId: sara.id, period: '1390-01' }).expect(400);
      await remind(coach.token, { classId }).expect(400);
      await remind(coach.token, {}).expect(400);
    });

    it('only the class coach may remind', async () => {
      await remind(sara.token, { classId, studentId: amir.id, period: prev() }).expect(403);
      await remind(parent.token, { all: true }).expect(403);
      await remind(other.token, { classId, studentId: sara.id, period: prev() }).expect(404);
      expect((await remind(other.token, { all: true }).expect(201)).body).toEqual({ sent: 0, skipped: 0 });
      // a student not in the class
      const outsider = await makeStudent(t, '09121500013', coach.id, 'محمد', 'صادقی');
      await remind(coach.token, { classId, studentId: outsider.id, period: prev() }).expect(404);
      await remind(coach.token, { classId: 'nope', studentId: sara.id, period: prev() }).expect(404);
      const n = (await t.http().get('/api/v1/notifications').set(auth(sara.token)).expect(200)).body.items;
      expect(n.filter((x: { type: string }) => x.type === 'tuition_reminder')).toHaveLength(0);
    });
  });
});
