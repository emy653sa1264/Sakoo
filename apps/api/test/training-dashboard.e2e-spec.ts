import { createTestApp, TestApp } from './test-app.js';
import { newUser, studentInput, auth } from './helpers.js';
import { makeCoach, makeStudent, classBody, tehranDate } from './training-helpers.js';

const weekday = (d: string) => (new Date(`${d}T00:00:00Z`).getUTCDay() + 1) % 7;

describe('coach dashboard', () => {
  let t: TestApp;
  let coach: { id: string; token: string };
  let other: { id: string; token: string };
  beforeAll(async () => { t = await createTestApp(); });
  afterAll(async () => { await t.close(); });
  beforeEach(async () => {
    await t.reset();
    coach = await makeCoach(t, '09121000001', '4218');
    other = await makeCoach(t, '09121000002', '5555', 'نرگس', 'توکلی');
  });

  it('is coach-only', async () => {
    const s = await makeStudent(t, '09121000011', coach.id);
    await t.http().get('/api/v1/coach/dashboard').set(auth(s.token)).expect(403);
  });

  it('works for a brand-new coach with no data', async () => {
    const r = await t.http().get('/api/v1/coach/dashboard').set(auth(coach.token)).expect(200);
    expect(r.body).toMatchObject({
      firstName: 'علی',
      date: tehranDate(0),
      todayClassCount: 0,
      nextSession: null,
      stats: { activeStudents: { value: 0, newThisMonth: 0 }, attendanceRate: { value: null } },
      today: [],
      nearBadge: [],
    });
    expect(r.body.attendanceWeekly).toHaveLength(8);
    expect(r.body.revenueMonthly).toHaveLength(6);
    expect(r.body.stats.revenue.estimated).toBe(true);
  });

  it('aggregates students, attendance, revenue estimate, near-badge and attention items', async () => {
    const sara = await makeStudent(t, '09121000011', coach.id);
    const amir = await makeStudent(t, '09121000012', coach.id, 'امیرعلی', 'کاظمی');
    const mohammad = await makeStudent(t, '09121000013', coach.id, 'محمد', 'صادقی');
    const today = tehranDate(0);
    const c = (
      await t
        .http()
        .post('/api/v1/coach/classes')
        .set(auth(coach.token))
        .send(classBody({ schedule: [{ weekday: weekday(today), start: '23:58', end: '23:59' }], feeToman: 1_000_000 }))
        .expect(201)
    ).body;
    await t.http().post(`/api/v1/coach/classes/${c.id}/students`).set(auth(coach.token)).send({ studentIds: [sara.id, amir.id, mohammad.id] }).expect(200);
    const p = (await t.http().post('/api/v1/coach/programs').set(auth(coach.token)).send({ templateId: 'tkd-kids-basic' })).body;
    await t.http().post(`/api/v1/coach/programs/${p.id}/assign`).set(auth(coach.token)).send({ classIds: [c.id] }).expect(200);

    // three past sessions where mohammad was absent each time
    for (const d of [-14, -7, 0]) {
      const date = tehranDate(d);
      const s = (await t.http().post(`/api/v1/coach/classes/${c.id}/sessions`).set(auth(coach.token)).send({ date, start: '10:00', end: '11:00' }).expect(201)).body;
      await t
        .http()
        .put(`/api/v1/coach/sessions/${s.id}/attendance`)
        .set(auth(coach.token))
        .send({ records: [{ studentId: sara.id, status: 'present' }, { studentId: amir.id, status: 'present' }, { studentId: mohammad.id, status: 'absent' }] })
        .expect(200);
    }
    await t.http().post(`/api/v1/coach/students/${sara.id}/progress`).set(auth(coach.token)).send({ skillKey: 'split-180', value: 96 }).expect(201);
    await t.http().post(`/api/v1/coach/students/${amir.id}/progress`).set(auth(coach.token)).send({ skillKey: 'poomsae-4', value: 91 }).expect(201);
    await t.http().post(`/api/v1/coach/students/${amir.id}/progress`).set(auth(coach.token)).send({ skillKey: 'balance', value: 40 }).expect(201);

    // a pending student request with this coach's code
    const pendingUser = await newUser(t, '09121000019');
    await t.http().post('/api/v1/registrations').set(auth(pendingUser)).send(await studentInput(t, pendingUser, '4218')).expect(201);

    const r = await t.http().get('/api/v1/coach/dashboard').set(auth(coach.token)).expect(200);
    const b = r.body;
    expect(b.stats.activeStudents.value).toBe(3);
    expect(b.stats.activeStudents.newThisMonth).toBe(3);
    expect(b.stats.revenue).toMatchObject({ estimated: true, toman: 3_000_000 });
    expect(b.revenueMonthly.at(-1).toman).toBe(3_000_000);
    expect(b.attendanceWeekly.at(-1).rate).toBe(67);
    expect(b.attendanceTarget).toBe(85);
    expect(b.todayClassCount).toBe(1);
    expect(b.today[0]).toMatchObject({ classId: c.id, recorded: true, programTitle: 'نونهالان · پایه' });
    expect(b.nearBadge.map((x: any) => [x.name, x.value])).toEqual([['سارا محمدی', 96], ['امیرعلی کاظمی', 91]]);
    expect(b.nearBadge[0]).toMatchObject({ skillName: 'اسپلیت ۱۸۰ درجه' });
    expect(b.attention.absentStreaks).toEqual([{ studentId: mohammad.id, name: 'محمد صادقی', count: 3, classTitle: c.title }]);
    expect(b.attention.pendingRequests).toBe(1);

    // isolation: the other coach sees none of it
    const o = await t.http().get('/api/v1/coach/dashboard').set(auth(other.token)).expect(200);
    expect(o.body.stats.activeStudents.value).toBe(0);
    expect(o.body.nearBadge).toEqual([]);
    expect(o.body.attention.pendingRequests).toBe(0);
  });
});
