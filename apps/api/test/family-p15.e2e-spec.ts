import { createTestApp, TestApp } from './test-app.js';
import { makeCoach, makeStudent, makeParent, classBody, auth, tehranDate } from './training-helpers.js';

const weekday = (d: string) => (new Date(`${d}T00:00:00Z`).getUTCDay() + 1) % 7;

describe('p15: child program, class next session, unlink authz', () => {
  let t: TestApp;
  let coach: { id: string; token: string };
  let sara: { id: string; token: string };
  let amir: { id: string; token: string };
  let parent: { id: string; token: string };
  let otherParent: { id: string; token: string };
  let classId: string;

  beforeAll(async () => { t = await createTestApp(); });
  afterAll(async () => { await t.close(); });
  beforeEach(async () => {
    await t.reset();
    coach = await makeCoach(t, '09121000001', '4218');
    sara = await makeStudent(t, '09121000011', coach.id);
    amir = await makeStudent(t, '09121000012', coach.id, 'امیرعلی', 'کاظمی');
    parent = await makeParent(t, '09121000021');
    otherParent = await makeParent(t, '09121000022', 'مهدی', 'کریمی');
    const c = await t.http().post('/api/v1/coach/classes').set(auth(coach.token))
      .send(classBody({ schedule: [{ weekday: weekday(tehranDate(1)), start: '16:00', end: '17:30' }] })).expect(201);
    classId = c.body.id;
    await t.http().post(`/api/v1/coach/classes/${classId}/students`).set(auth(coach.token)).send({ studentIds: [sara.id] }).expect(200);
    const code = (await t.http().post('/api/v1/student/parent-link-code').set(auth(sara.token)).expect(201)).body.code;
    await t.http().post('/api/v1/parent/children').set(auth(parent.token)).send({ code }).expect(201);
  });

  it("parent sees the linked child's program, same shape as the student's own", async () => {
    expect((await t.http().get(`/api/v1/parent/children/${sara.id}/program`).set(auth(parent.token)).expect(200)).body).toEqual([]);
    const p = (await t.http().post('/api/v1/coach/programs').set(auth(coach.token)).send({ templateId: 'tkd-kids-basic' })).body;
    await t.http().post(`/api/v1/coach/programs/${p.id}/assign`).set(auth(coach.token)).send({ classIds: [classId] }).expect(200);
    const own = (await t.http().get('/api/v1/student/program').set(auth(sara.token)).expect(200)).body;
    const viaParent = (await t.http().get(`/api/v1/parent/children/${sara.id}/program`).set(auth(parent.token)).expect(200)).body;
    expect(viaParent).toEqual(own);
    expect(viaParent[0]).toMatchObject({ id: p.id, title: 'نونهالان · پایه', currentWeek: 1 });
  });

  it('child program: unlinked child / other parent → 404, other roles → 403', async () => {
    const r = await t.http().get(`/api/v1/parent/children/${amir.id}/program`).set(auth(parent.token)).expect(404);
    expect(r.body.code).toBe('CHILD_NOT_FOUND');
    await t.http().get(`/api/v1/parent/children/${sara.id}/program`).set(auth(otherParent.token)).expect(404);
    await t.http().get('/api/v1/parent/children/not-an-id/program').set(auth(parent.token)).expect(404);
    await t.http().get(`/api/v1/parent/children/${sara.id}/program`).set(auth(sara.token)).expect(403);
    await t.http().get(`/api/v1/parent/children/${sara.id}/program`).set(auth(coach.token)).expect(403);
  });

  it('student classes include the next session of each class', async () => {
    const classes = (await t.http().get('/api/v1/student/classes').set(auth(sara.token)).expect(200)).body;
    expect(classes[0]).toMatchObject({ id: classId, feeToman: expect.any(Number), coachName: 'علی رضایی' });
    expect(classes[0].nextSession).toMatchObject({ classId, date: tehranDate(1), start: '16:00' });
    expect((await t.http().get('/api/v1/student/classes').set(auth(amir.token)).expect(200)).body).toEqual([]);
  });

  it('unlink: other roles → 403, other parent → 404 and the link survives', async () => {
    await t.http().delete(`/api/v1/parent/children/${sara.id}`).set(auth(sara.token)).expect(403);
    await t.http().delete(`/api/v1/parent/children/${sara.id}`).set(auth(coach.token)).expect(403);
    await t.http().delete(`/api/v1/parent/children/${sara.id}`).set(auth(otherParent.token)).expect(404);
    const list = (await t.http().get('/api/v1/parent/children').set(auth(parent.token)).expect(200)).body;
    expect(list.map((c: any) => c.id)).toEqual([sara.id]);
  });
});
