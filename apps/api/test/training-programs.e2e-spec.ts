import { createTestApp, TestApp } from './test-app.js';
import { makeCoach, makeStudent, classBody, auth, eventually } from './training-helpers.js';

describe('training programs', () => {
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

  const P = '/api/v1/coach/programs';
  const T = '/api/v1/training/templates';

  it('lists standard templates per discipline (coach only)', async () => {
    const all = await t.http().get(T).set(auth(coach.token)).expect(200);
    const disciplines = new Set(all.body.map((x: any) => x.disciplineId));
    for (const d of ['taekwondo', 'wushu', 'kungfu']) expect(disciplines.has(d)).toBe(true);
    const tkd = await t.http().get(T).query({ disciplineId: 'taekwondo' }).set(auth(coach.token)).expect(200);
    expect(tkd.body.every((x: any) => x.disciplineId === 'taekwondo')).toBe(true);
    const basic = tkd.body.find((x: any) => x.title === 'نونهالان · پایه');
    expect(basic).toMatchObject({ weeks: 12, sessionsPerWeek: 3 });
    const full = await t.http().get(`${T}/${basic.id}`).set(auth(coach.token)).expect(200);
    expect(full.body.items.length).toBeGreaterThan(10);
    expect(full.body.items.every((i: any) => i.week >= 1 && i.week <= 12)).toBe(true);
    await t.http().get(`${T}/nope`).set(auth(coach.token)).expect(404);
    await t.http().get(T).set(auth(sara.token)).expect(403);
  });

  it('creates a program from a template and customises it', async () => {
    const tkd = (await t.http().get(T).query({ disciplineId: 'taekwondo' }).set(auth(coach.token))).body;
    const basic = tkd.find((x: any) => x.title === 'نونهالان · پایه');
    const p = await t.http().post(P).set(auth(coach.token)).send({ templateId: basic.id }).expect(201);
    expect(p.body).toMatchObject({ title: 'نونهالان · پایه', templateId: basic.id, weeks: 12, assignedStudentCount: 0 });
    expect(p.body.items[0]).toHaveProperty('id');

    const patched = await t
      .http()
      .patch(`${P}/${p.body.id}`)
      .set(auth(coach.token))
      .send({ title: 'نونهالان · پایه (گروه آ)', items: [{ week: 1, title: 'گرم‌کردن پویا', durationMin: 10 }] })
      .expect(200);
    expect(patched.body.title).toBe('نونهالان · پایه (گروه آ)');
    expect(patched.body.items).toHaveLength(1);

    const tooLong = await t.http().patch(`${P}/${p.body.id}`).set(auth(coach.token)).send({ weeks: 0 }).expect(400);
    expect(tooLong.body.code).toBe('VALIDATION_ERROR');
    const shrink = await t.http().patch(`${P}/${p.body.id}`).set(auth(coach.token)).send({ items: [{ week: 20, title: 'خارج از بازه' }] }).expect(422);
    expect(shrink.body.code).toBe('ITEM_WEEK_OUT_OF_RANGE');

    const unknown = await t.http().post(P).set(auth(coach.token)).send({ templateId: 'nope' }).expect(404);
    expect(unknown.body.code).toBe('TEMPLATE_NOT_FOUND');
  });

  it('creates from scratch and validates the discipline', async () => {
    const body = { title: 'برنامهٔ خالی', disciplineId: 'wushu', weeks: 4, sessionsPerWeek: 2, items: [] };
    const p = await t.http().post(P).set(auth(coach.token)).send(body).expect(201);
    expect(p.body.templateId).toBeUndefined();
    await t.http().post(P).set(auth(coach.token)).send({ ...body, disciplineId: 'curling' }).expect(422);
    const list = await t.http().get(P).set(auth(coach.token)).expect(200);
    expect(list.body.map((x: any) => x.id)).toEqual([p.body.id]);
    expect((await t.http().get(P).set(auth(other.token))).body).toEqual([]);
  });

  it('assigns to own students and classes, notifying them', async () => {
    const p = (await t.http().post(P).set(auth(coach.token)).send({ title: 'انعطاف', disciplineId: 'taekwondo', weeks: 4, sessionsPerWeek: 2, items: [{ week: 1, title: 'کشش ایستا' }] })).body;
    const c = (await t.http().post('/api/v1/coach/classes').set(auth(coach.token)).send(classBody())).body;
    await t.http().post(`/api/v1/coach/classes/${c.id}/students`).set(auth(coach.token)).send({ studentIds: [amir.id] }).expect(200);

    const r = await t.http().post(`${P}/${p.id}/assign`).set(auth(coach.token)).send({ studentIds: [sara.id], classIds: [c.id] }).expect(200);
    expect(r.body).toMatchObject({ assignedStudentCount: 1, classIds: [c.id] });
    const cls = await t.http().get(`/api/v1/coach/classes/${c.id}`).set(auth(coach.token)).expect(200);
    expect(cls.body.programId).toBe(p.id);

    for (const s of [sara, amir]) {
      await eventually(async () => {
        const n = await t.http().get('/api/v1/notifications').set(auth(s.token)).expect(200);
        expect(n.body.items.some((i: any) => i.type === 'program_assigned')).toBe(true);
      });
    }

    const notMine = await t.http().post(`${P}/${p.id}/assign`).set(auth(coach.token)).send({ studentIds: [stranger.id] }).expect(404);
    expect(notMine.body.code).toBe('STUDENT_NOT_FOUND');
    await t.http().post(`${P}/${p.id}/assign`).set(auth(coach.token)).send({}).expect(400);
  });

  it("another coach cannot read, edit or assign this coach's program", async () => {
    const p = (await t.http().post(P).set(auth(coach.token)).send({ title: 'انعطاف', disciplineId: 'taekwondo', weeks: 4, sessionsPerWeek: 2, items: [] })).body;
    for (const req of [
      t.http().get(`${P}/${p.id}`),
      t.http().patch(`${P}/${p.id}`).send({ title: 'دزدی' }),
      t.http().post(`${P}/${p.id}/assign`).send({ studentIds: [stranger.id] }),
    ]) {
      const r = await req.set(auth(other.token)).expect(404);
      expect(r.body.code).toBe('PROGRAM_NOT_FOUND');
    }
  });
});
