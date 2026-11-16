import { createTestApp, TestApp } from './test-app.js';
import { makeCoach, makeStudent, auth, eventually } from './training-helpers.js';

describe('skill progress and badges', () => {
  let t: TestApp;
  let coach: { id: string; token: string };
  let other: { id: string; token: string };
  let sara: { id: string; token: string };
  beforeAll(async () => { t = await createTestApp(); });
  afterAll(async () => { await t.close(); });
  beforeEach(async () => {
    await t.reset();
    coach = await makeCoach(t, '09121000001', '4218');
    other = await makeCoach(t, '09121000002', '5555', 'نرگس', 'توکلی');
    sara = await makeStudent(t, '09121000011', coach.id);
  });

  const S = () => `/api/v1/coach/students/${sara.id}`;
  const record = (value: number, over: Record<string, unknown> = {}, token = coach.token) =>
    t.http().post(`${S()}/progress`).set(auth(token)).send({ skillKey: 'split-180', value, ...over });

  it('records progress with deltas and history', async () => {
    const a = await record(91, { note: 'شروع خوب' }).expect(201);
    expect(a.body.skill).toMatchObject({ skillKey: 'split-180', skillName: 'اسپلیت ۱۸۰ درجه', value: 91, delta: 91 });
    expect(a.body.badge).toBeNull();
    const b = await record(96, { note: 'پای چپ کامل روی زمین. فقط ۴٪ مانده!' }).expect(201);
    expect(b.body.skill).toMatchObject({ value: 96, delta: 5, previous: 91 });

    const list = await t.http().get(`${S()}/progress`).set(auth(coach.token)).expect(200);
    expect(list.body).toHaveLength(1);
    expect(list.body[0].history.map((h: any) => h.value)).toEqual([96, 91]);
    expect(list.body[0].history[0]).toMatchObject({ delta: 5, note: 'پای چپ کامل روی زمین. فقط ۴٪ مانده!' });
  });

  it('custom skills need a name; values are clamped by validation', async () => {
    await record(5, { skillKey: 'custom-balance' }).expect(400);
    const r = await record(5, { skillKey: 'custom-balance', skillName: 'بالانس روی دست' }).expect(201);
    expect(r.body.skill.skillName).toBe('بالانس روی دست');
    await record(101).expect(400);
  });

  it('reaching 100 awards one skill badge and notifies the student', async () => {
    await record(96).expect(201);
    const r = await record(100).expect(201);
    expect(r.body.badge).toMatchObject({ key: 'skill:split-180', kind: 'skill', title: 'اسپلیت ۱۸۰ درجه' });
    // dropping and reaching 100 again does not duplicate the badge
    await record(98).expect(201);
    const again = await record(100).expect(201);
    expect(again.body.badge).toBeNull();
    const p = await t.http().get(S()).set(auth(coach.token)).expect(200);
    expect(p.body.badges).toHaveLength(1);

    await eventually(async () => {
      const n = await t.http().get('/api/v1/notifications').set(auth(sara.token)).expect(200);
      expect(n.body.items.filter((i: any) => i.type === 'badge_awarded')).toHaveLength(1);
      expect(n.body.items.some((i: any) => i.type === 'progress_updated')).toBe(true);
    });
  });

  it('awards manual badges once per key', async () => {
    const r = await t.http().post(`${S()}/badges`).set(auth(coach.token)).send({ title: 'کمربند آبی', key: 'belt-blue' }).expect(201);
    expect(r.body).toMatchObject({ kind: 'manual', key: 'manual:belt-blue', title: 'کمربند آبی' });
    const dup = await t.http().post(`${S()}/badges`).set(auth(coach.token)).send({ title: 'کمربند آبی', key: 'belt-blue' }).expect(409);
    expect(dup.body.code).toBe('BADGE_EXISTS');
    await t.http().post(`${S()}/badges`).set(auth(coach.token)).send({ title: 'بدون کلید' }).expect(201);
  });

  it("another coach cannot record or read this coach's student progress", async () => {
    const r = await record(50, {}, other.token).expect(404);
    expect(r.body.code).toBe('STUDENT_NOT_FOUND');
    await t.http().get(`${S()}/progress`).set(auth(other.token)).expect(404);
    await t.http().post(`${S()}/badges`).set(auth(other.token)).send({ title: 'جعلی' }).expect(404);
    await t.http().post(`${S()}/progress`).set(auth(sara.token)).send({ skillKey: 'split-180', value: 100 }).expect(403);
  });
});
