import { createTestApp, TestApp } from './test-app.js';
import { makeCoach, makeStudent, classBody, auth, eventually, tehranDate } from './training-helpers.js';

/** Persian weekday (0 = Saturday) of a YYYY-MM-DD date. */
const weekday = (d: string) => (new Date(`${d}T00:00:00Z`).getUTCDay() + 1) % 7;

describe('sessions and attendance', () => {
  let t: TestApp;
  let coach: { id: string; token: string };
  let other: { id: string; token: string };
  let sara: { id: string; token: string };
  let amir: { id: string; token: string };
  let stranger: { id: string; token: string };
  let classId: string;
  const today = tehranDate(0);

  beforeAll(async () => { t = await createTestApp(); });
  afterAll(async () => { await t.close(); });
  beforeEach(async () => {
    await t.reset();
    coach = await makeCoach(t, '09121000001', '4218');
    other = await makeCoach(t, '09121000002', '5555', 'نرگس', 'توکلی');
    sara = await makeStudent(t, '09121000011', coach.id);
    amir = await makeStudent(t, '09121000012', coach.id, 'امیرعلی', 'کاظمی');
    stranger = await makeStudent(t, '09121000013', other.id, 'کیان', 'مرادی');
    const c = await t
      .http()
      .post('/api/v1/coach/classes')
      .set(auth(coach.token))
      .send(classBody({ schedule: [{ weekday: weekday(today), start: '16:00', end: '17:30' }] }))
      .expect(201);
    classId = c.body.id;
    await t.http().post(`/api/v1/coach/classes/${classId}/students`).set(auth(coach.token)).send({ studentIds: [sara.id, amir.id] }).expect(200);
  });

  const openSession = async (date = today, token = coach.token) =>
    (await t.http().post(`/api/v1/coach/classes/${classId}/sessions`).set(auth(token)).send({ date }).expect(201)).body;

  it("lists today's scheduled classes before any session exists", async () => {
    const r = await t.http().get('/api/v1/coach/sessions').set(auth(coach.token)).expect(200);
    expect(r.body.date).toBe(today);
    expect(r.body.items).toHaveLength(1);
    expect(r.body.items[0]).toMatchObject({ classId, start: '16:00', end: '17:30', studentCount: 2, sessionId: null, recorded: false });
    const tomorrow = await t.http().get('/api/v1/coach/sessions').query({ date: tehranDate(1) }).set(auth(coach.token)).expect(200);
    expect(tomorrow.body.items).toHaveLength(0);
  });

  it('opens a session idempotently from the schedule and shows the roster', async () => {
    const s1 = await openSession();
    const s2 = await openSession();
    expect(s2.id).toBe(s1.id);
    expect(s1).toMatchObject({ classId, date: today, start: '16:00', end: '17:30', recorded: false });
    expect(s1.students.map((s: any) => s.name).sort()).toEqual(['امیرعلی کاظمی', 'سارا محمدی'].sort());
    expect(s1.students[0]).toMatchObject({ status: null, attendanceRate: null, absentStreak: 0 });

    const noSlot = await t.http().post(`/api/v1/coach/classes/${classId}/sessions`).set(auth(coach.token)).send({ date: tehranDate(1) }).expect(422);
    expect(noSlot.body.code).toBe('NO_CLASS_ON_DATE');
    const adHoc = await t
      .http()
      .post(`/api/v1/coach/classes/${classId}/sessions`)
      .set(auth(coach.token))
      .send({ date: tehranDate(1), start: '10:00', end: '11:00' })
      .expect(201);
    expect(adHoc.body.start).toBe('10:00');
  });

  it('records attendance, updates rates, and notifies students', async () => {
    const s = await openSession();
    const r = await t
      .http()
      .put(`/api/v1/coach/sessions/${s.id}/attendance`)
      .set(auth(coach.token))
      .send({ records: [{ studentId: sara.id, status: 'present' }, { studentId: amir.id, status: 'late' }] })
      .expect(200);
    expect(r.body.recorded).toBe(true);
    expect(r.body.counts).toEqual({ present: 1, late: 1, absent: 0 });
    expect(r.body.students.find((x: any) => x.id === amir.id)).toMatchObject({ status: 'late', attendanceRate: 100 });

    // correcting one mark keeps the others
    const fix = await t
      .http()
      .put(`/api/v1/coach/sessions/${s.id}/attendance`)
      .set(auth(coach.token))
      .send({ records: [{ studentId: amir.id, status: 'absent' }] })
      .expect(200);
    expect(fix.body.counts).toEqual({ present: 1, late: 0, absent: 1 });
    expect(fix.body.students.find((x: any) => x.id === amir.id)).toMatchObject({ status: 'absent', attendanceRate: 0, absentStreak: 1 });

    const day = await t.http().get('/api/v1/coach/sessions').set(auth(coach.token)).expect(200);
    expect(day.body.items[0]).toMatchObject({ sessionId: s.id, recorded: true, counts: { present: 1, late: 0, absent: 1 } });

    const list = await t.http().get(`/api/v1/coach/classes/${classId}/sessions`).set(auth(coach.token)).expect(200);
    expect(list.body.map((x: any) => x.id)).toEqual([s.id]);

    const n = await eventually(async () => {
      const x = await t.http().get('/api/v1/notifications').set(auth(sara.token)).expect(200);
      const a = x.body.items.find((i: any) => i.type === 'attendance_recorded');
      expect(a).toBeTruthy();
      return a;
    });
    expect(n.body).toContain('حاضر');
  });

  it('rejects marks for students outside the class and future sessions', async () => {
    const s = await openSession();
    const r = await t
      .http()
      .put(`/api/v1/coach/sessions/${s.id}/attendance`)
      .set(auth(coach.token))
      .send({ records: [{ studentId: stranger.id, status: 'present' }] })
      .expect(422);
    expect(r.body.code).toBe('STUDENT_NOT_IN_CLASS');
    const bad = await t.http().put(`/api/v1/coach/sessions/${s.id}/attendance`).set(auth(coach.token)).send({ records: [{ studentId: sara.id, status: 'sick' }] }).expect(400);
    expect(bad.body.code).toBe('VALIDATION_ERROR');

    const future = await t
      .http()
      .post(`/api/v1/coach/classes/${classId}/sessions`)
      .set(auth(coach.token))
      .send({ date: tehranDate(3), start: '10:00', end: '11:00' })
      .expect(201);
    const f = await t
      .http()
      .put(`/api/v1/coach/sessions/${future.body.id}/attendance`)
      .set(auth(coach.token))
      .send({ records: [{ studentId: sara.id, status: 'present' }] })
      .expect(422);
    expect(f.body.code).toBe('SESSION_IN_FUTURE');
  });

  it("another coach cannot open, read or mark this coach's sessions", async () => {
    const s = await openSession();
    await t.http().post(`/api/v1/coach/classes/${classId}/sessions`).set(auth(other.token)).send({ date: today }).expect(404);
    const g = await t.http().get(`/api/v1/coach/sessions/${s.id}`).set(auth(other.token)).expect(404);
    expect(g.body.code).toBe('SESSION_NOT_FOUND');
    await t
      .http()
      .put(`/api/v1/coach/sessions/${s.id}/attendance`)
      .set(auth(other.token))
      .send({ records: [{ studentId: sara.id, status: 'absent' }] })
      .expect(404);
    const day = await t.http().get('/api/v1/coach/sessions').set(auth(other.token)).expect(200);
    expect(day.body.items).toHaveLength(0);
    await t.http().get('/api/v1/coach/sessions').query({ date: '2026-13-45' }).set(auth(coach.token)).expect(400);
  });
});
