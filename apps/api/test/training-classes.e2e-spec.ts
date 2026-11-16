import { createTestApp, TestApp } from './test-app.js';
import { makeCoach, makeStudent, makeParent, classBody, auth, eventually } from './training-helpers.js';

describe('coach classes and roster', () => {
  let t: TestApp;
  let coach: { id: string; token: string };
  let other: { id: string; token: string };
  let sara: { id: string; token: string };
  let amir: { id: string; token: string };
  let stranger: { id: string; token: string };
  beforeAll(async () => { t = await createTestApp(); });
  afterAll(async () => { await t.close(); });
  beforeEach(async () => {
    await t.reset();
    coach = await makeCoach(t, '09121000001', '4218');
    other = await makeCoach(t, '09121000002', '5555', 'نرگس', 'توکلی');
    sara = await makeStudent(t, '09121000011', coach.id);
    amir = await makeStudent(t, '09121000012', coach.id, 'امیرعلی', 'کاظمی');
    stranger = await makeStudent(t, '09121000013', other.id, 'کیان', 'مرادی');
  });

  const C = '/api/v1/coach/classes';
  const create = async (token = coach.token, over: Record<string, unknown> = {}) =>
    (await t.http().post(C).set(auth(token)).send(classBody(over)).expect(201)).body;

  it('only approved coaches may use coach routes', async () => {
    await t.http().get(C).set(auth(sara.token)).expect(403);
    const parent = await makeParent(t, '09121000021');
    await t.http().get('/api/v1/coach/students').set(auth(parent.token)).expect(403);
    await t.http().get(C).expect(401);
  });

  it('creates, lists, reads, updates and archives a class', async () => {
    const c = await create();
    expect(c).toMatchObject({ title: 'تکواندو نونهالان · گروه آ', capacity: 20, feeToman: 1_800_000, studentCount: 0, active: true });
    expect(c.schedule).toEqual([{ weekday: 1, start: '16:00', end: '17:30' }]);
    expect(c.disciplineName).toBe('تکواندو');

    const list = await t.http().get(C).set(auth(coach.token)).expect(200);
    expect(list.body.map((x: any) => x.id)).toEqual([c.id]);

    const patched = await t.http().patch(`${C}/${c.id}`).set(auth(coach.token)).send({ capacity: 25, location: 'سالن ۳' }).expect(200);
    expect(patched.body).toMatchObject({ capacity: 25, location: 'سالن ۳' });

    await t.http().delete(`${C}/${c.id}`).set(auth(coach.token)).expect(204);
    expect((await t.http().get(C).set(auth(coach.token))).body).toHaveLength(0);
    const all = await t.http().get(C).query({ all: 'true' }).set(auth(coach.token)).expect(200);
    expect(all.body[0].active).toBe(false);
  });

  it('validates input and unknown disciplines', async () => {
    const bad = await t.http().post(C).set(auth(coach.token)).send(classBody({ feeToman: -5 })).expect(400);
    expect(bad.body.code).toBe('VALIDATION_ERROR');
    const r = await t.http().post(C).set(auth(coach.token)).send(classBody({ disciplineId: 'curling' })).expect(422);
    expect(r.body.code).toBe('UNKNOWN_DISCIPLINE');
  });

  it("another coach cannot see or change someone else's class", async () => {
    const c = await create();
    for (const req of [
      t.http().get(`${C}/${c.id}`),
      t.http().patch(`${C}/${c.id}`).send({ capacity: 3 }),
      t.http().delete(`${C}/${c.id}`),
      t.http().post(`${C}/${c.id}/students`).send({ studentIds: [stranger.id] }),
    ]) {
      const r = await req.set(auth(other.token)).expect(404);
      expect(r.body.code).toBe('CLASS_NOT_FOUND');
    }
    await t.http().get(`${C}/not-an-id`).set(auth(coach.token)).expect(404);
  });

  it('enrolls own students only, respects capacity, and notifies the student', async () => {
    const c = await create(coach.token, { capacity: 1 });
    const notMine = await t.http().post(`${C}/${c.id}/students`).set(auth(coach.token)).send({ studentIds: [stranger.id] }).expect(404);
    expect(notMine.body.code).toBe('STUDENT_NOT_FOUND');

    const full = await t.http().post(`${C}/${c.id}/students`).set(auth(coach.token)).send({ studentIds: [sara.id, amir.id] }).expect(422);
    expect(full.body.code).toBe('CLASS_FULL');

    const ok = await t.http().post(`${C}/${c.id}/students`).set(auth(coach.token)).send({ studentIds: [sara.id] }).expect(200);
    expect(ok.body.studentCount).toBe(1);
    expect(ok.body.students).toEqual([{ id: sara.id, name: 'سارا محمدی' }]);
    // idempotent
    await t.http().post(`${C}/${c.id}/students`).set(auth(coach.token)).send({ studentIds: [sara.id] }).expect(200);

    const shrink = await t.http().patch(`${C}/${c.id}`).set(auth(coach.token)).send({ capacity: 1 }).expect(200);
    expect(shrink.body.capacity).toBe(1);
    await t.http().post(`${C}/${c.id}/students`).set(auth(coach.token)).send({ studentIds: [amir.id] }).expect(422);

    const n = await eventually(async () => {
      const r = await t.http().get('/api/v1/notifications').set(auth(sara.token)).expect(200);
      expect(r.body.total).toBe(1);
      return r.body.items[0];
    });
    expect(n).toMatchObject({ type: 'class_enrolled' });

    await t.http().delete(`${C}/${c.id}/students/${sara.id}`).set(auth(coach.token)).expect(200);
    expect((await t.http().get(`${C}/${c.id}`).set(auth(coach.token))).body.studentCount).toBe(0);
  });

  it('refuses to shrink capacity below enrolment', async () => {
    const c = await create();
    await t.http().post(`${C}/${c.id}/students`).set(auth(coach.token)).send({ studentIds: [sara.id, amir.id] }).expect(200);
    const r = await t.http().patch(`${C}/${c.id}`).set(auth(coach.token)).send({ capacity: 1 }).expect(422);
    expect(r.body.code).toBe('CAPACITY_BELOW_ENROLLED');
  });

  it('lists the roster of students registered under the coach code', async () => {
    const c = await create();
    await t.http().post(`${C}/${c.id}/students`).set(auth(coach.token)).send({ studentIds: [sara.id] }).expect(200);
    const r = await t.http().get('/api/v1/coach/students').set(auth(coach.token)).expect(200);
    expect(r.body.map((s: any) => s.name).sort()).toEqual(['امیرعلی کاظمی', 'سارا محمدی'].sort());
    const s = r.body.find((x: any) => x.id === sara.id);
    expect(s.classes).toEqual([{ id: c.id, title: c.title }]);
    expect(s).toHaveProperty('attendanceRate', null);

    const otherRoster = await t.http().get('/api/v1/coach/students').set(auth(other.token)).expect(200);
    expect(otherRoster.body.map((x: any) => x.id)).toEqual([stranger.id]);
  });

  it('student profile, belt update, and authz on other coaches students', async () => {
    const patch = await t.http().patch(`/api/v1/coach/students/${sara.id}`).set(auth(coach.token)).send({ belt: 'آبی' }).expect(200);
    expect(patch.body).toMatchObject({ id: sara.id, belt: 'آبی' });
    const p = await t.http().get(`/api/v1/coach/students/${sara.id}`).set(auth(coach.token)).expect(200);
    expect(p.body).toMatchObject({ id: sara.id, name: 'سارا محمدی', belt: 'آبی', classes: [], skills: [], badges: [] });
    expect(p.body.attendance).toEqual({ present: 0, late: 0, absent: 0, rate: null, recent: [] });

    const r = await t.http().get(`/api/v1/coach/students/${sara.id}`).set(auth(other.token)).expect(404);
    expect(r.body.code).toBe('STUDENT_NOT_FOUND');
    await t.http().patch(`/api/v1/coach/students/${sara.id}`).set(auth(other.token)).send({ belt: 'زرد' }).expect(404);
  });
});
