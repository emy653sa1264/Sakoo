import { createTestApp, TestApp } from './test-app.js';
import { makeCoach, makeStudent, makeParent, classBody, auth, eventually, tehranDate } from './training-helpers.js';

const weekday = (d: string) => (new Date(`${d}T00:00:00Z`).getUTCDay() + 1) % 7;

describe('student and parent views', () => {
  let t: TestApp;
  let coach: { id: string; token: string };
  let sara: { id: string; token: string };
  let amir: { id: string; token: string };
  let parent: { id: string; token: string };
  let otherParent: { id: string; token: string };
  let classId: string;
  const today = tehranDate(0);

  beforeAll(async () => { t = await createTestApp(); });
  afterAll(async () => { await t.close(); });
  beforeEach(async () => {
    await t.reset();
    coach = await makeCoach(t, '09121000001', '4218');
    sara = await makeStudent(t, '09121000011', coach.id);
    amir = await makeStudent(t, '09121000012', coach.id, 'امیرعلی', 'کاظمی');
    parent = await makeParent(t, '09121000021');
    otherParent = await makeParent(t, '09121000022', 'مهدی', 'کریمی');
    const c = await t
      .http()
      .post('/api/v1/coach/classes')
      .set(auth(coach.token))
      .send(classBody({ schedule: [{ weekday: weekday(today), start: '00:00', end: '00:30' }, { weekday: weekday(tehranDate(1)), start: '16:00', end: '17:30' }] }))
      .expect(201);
    classId = c.body.id;
    await t.http().post(`/api/v1/coach/classes/${classId}/students`).set(auth(coach.token)).send({ studentIds: [sara.id, amir.id] }).expect(200);
  });

  const markToday = async (status: string, studentId = sara.id) => {
    const s = (await t.http().post(`/api/v1/coach/classes/${classId}/sessions`).set(auth(coach.token)).send({ date: today }).expect(201)).body;
    await t.http().put(`/api/v1/coach/sessions/${s.id}/attendance`).set(auth(coach.token)).send({ records: [{ studentId, status }] }).expect(200);
  };
  const linkParent = async (p = parent, s = sara) => {
    const code = (await t.http().post('/api/v1/student/parent-link-code').set(auth(s.token)).expect(201)).body;
    expect(code.code).toMatch(/^\d{6}$/);
    return t.http().post('/api/v1/parent/children').set(auth(p.token)).send({ code: code.code }).expect(201);
  };

  describe('student', () => {
    it('only students can use /student routes', async () => {
      await t.http().get('/api/v1/student/dashboard').set(auth(coach.token)).expect(403);
      await t.http().get('/api/v1/student/dashboard').set(auth(parent.token)).expect(403);
    });

    it('dashboard shows coach, next class, attendance, goal, today training and badges', async () => {
      await markToday('present');
      await t.http().post(`/api/v1/coach/students/${sara.id}/progress`).set(auth(coach.token)).send({ skillKey: 'split-180', value: 96 }).expect(201);
      await t.http().post(`/api/v1/coach/students/${sara.id}/progress`).set(auth(coach.token)).send({ skillKey: 'ap-chagi', value: 100 }).expect(201);
      const p = (await t.http().post('/api/v1/coach/programs').set(auth(coach.token)).send({ templateId: 'tkd-kids-basic' })).body;
      await t.http().post(`/api/v1/coach/programs/${p.id}/assign`).set(auth(coach.token)).send({ classIds: [classId] }).expect(200);

      const d = await t.http().get('/api/v1/student/dashboard').set(auth(sara.token)).expect(200);
      expect(d.body.name).toBe('سارا محمدی');
      expect(d.body.coach).toMatchObject({ id: coach.id, name: 'علی رضایی', coachCode: '4218' });
      expect(d.body.nearestGoal).toMatchObject({ skillKey: 'split-180', value: 96, remaining: 4 });
      expect(d.body.nextSession).toMatchObject({ classId, date: tehranDate(1), start: '16:00' });
      expect(d.body.attendanceMonth).toMatchObject({ present: 1, rate: 100 });
      expect(d.body.todayTraining).toMatchObject({ programId: p.id, title: 'نونهالان · پایه', currentWeek: 1 });
      expect(d.body.todayTraining.items.length).toBeGreaterThan(0);
      expect(d.body.badgeCount).toBe(1);
    });

    it('lists coach, classes, attendance, programs, progress history and badges (earned + locked)', async () => {
      await markToday('late');
      await t.http().post(`/api/v1/coach/students/${sara.id}/progress`).set(auth(coach.token)).send({ skillKey: 'split-180', value: 91 }).expect(201);
      await t.http().post(`/api/v1/coach/students/${sara.id}/progress`).set(auth(coach.token)).send({ skillKey: 'split-180', value: 96 }).expect(201);
      await t.http().post(`/api/v1/coach/students/${sara.id}/badges`).set(auth(coach.token)).send({ title: 'کمربند آبی' }).expect(201);

      const coachInfo = await t.http().get('/api/v1/student/coach').set(auth(sara.token)).expect(200);
      expect(coachInfo.body).toMatchObject({ id: coach.id, name: 'علی رضایی', coachCode: '4218' });
      const classes = await t.http().get('/api/v1/student/classes').set(auth(sara.token)).expect(200);
      expect(classes.body).toHaveLength(1);
      expect(classes.body[0]).toMatchObject({ id: classId, coachName: 'علی رضایی' });
      expect(classes.body[0]).not.toHaveProperty('students');
      const att = await t.http().get('/api/v1/student/attendance').set(auth(sara.token)).expect(200);
      expect(att.body.summary).toMatchObject({ late: 1, rate: 100 });
      expect(att.body.recent[0]).toMatchObject({ date: today, status: 'late' });
      const prog = await t.http().get('/api/v1/student/progress').set(auth(sara.token)).expect(200);
      expect(prog.body[0]).toMatchObject({ skillKey: 'split-180', value: 96 });
      const one = await t.http().get('/api/v1/student/progress/split-180').set(auth(sara.token)).expect(200);
      expect(one.body.history.map((h: any) => h.value)).toEqual([96, 91]);
      await t.http().get('/api/v1/student/progress/nope').set(auth(sara.token)).expect(404);
      const badges = await t.http().get('/api/v1/student/badges').set(auth(sara.token)).expect(200);
      expect(badges.body.earned.map((b: any) => b.title)).toEqual(['کمربند آبی']);
      expect(badges.body.locked).toEqual([{ key: 'skill:split-180', title: 'اسپلیت ۱۸۰ درجه', value: 96 }]);
      expect(badges.body.certificates).toEqual([]);
      expect((await t.http().get('/api/v1/student/program').set(auth(sara.token)).expect(200)).body).toEqual([]);
    });

    it("a student only ever sees their own data (amir doesn't see sara's)", async () => {
      await t.http().post(`/api/v1/coach/students/${sara.id}/progress`).set(auth(coach.token)).send({ skillKey: 'split-180', value: 96 }).expect(201);
      const prog = await t.http().get('/api/v1/student/progress').set(auth(amir.token)).expect(200);
      expect(prog.body).toEqual([]);
    });
  });

  describe('parent', () => {
    it('links a child with a one-time code and lists children', async () => {
      const r = await linkParent();
      expect(r.body).toMatchObject({ id: sara.id, name: 'سارا محمدی', coachName: 'علی رضایی' });
      const list = await t.http().get('/api/v1/parent/children').set(auth(parent.token)).expect(200);
      expect(list.body.map((c: any) => c.id)).toEqual([sara.id]);

      // code is single use
      const code = (await t.http().post('/api/v1/student/parent-link-code').set(auth(sara.token)).expect(201)).body.code;
      await t.http().post('/api/v1/parent/children').set(auth(otherParent.token)).send({ code }).expect(201);
      const reuse = await t.http().post('/api/v1/parent/children').set(auth(parent.token)).send({ code }).expect(422);
      expect(reuse.body.code).toBe('INVALID_LINK_CODE');

      await eventually(async () => {
        const n = await t.http().get('/api/v1/notifications').set(auth(sara.token)).expect(200);
        expect(n.body.items.some((i: any) => i.type === 'parent_linked')).toBe(true);
      });
    });

    it('rate-limits wrong codes', async () => {
      for (let i = 0; i < 10; i++) {
        await t.http().post('/api/v1/parent/children').set(auth(parent.token)).send({ code: '000000' }).expect(422);
      }
      const r = await t.http().post('/api/v1/parent/children').set(auth(parent.token)).send({ code: '000000' }).expect(429);
      expect(r.body.code).toBe('TOO_MANY_ATTEMPTS');
    });

    it("dashboard: today's attendance, week at a glance, coach; other parents get 404", async () => {
      await linkParent();
      await markToday('present');
      await t.http().post(`/api/v1/coach/students/${sara.id}/progress`).set(auth(coach.token)).send({ skillKey: 'split-180', value: 12 }).expect(201);
      const d = await t.http().get(`/api/v1/parent/children/${sara.id}/dashboard`).set(auth(parent.token)).expect(200);
      expect(d.body.child).toMatchObject({ id: sara.id, name: 'سارا محمدی' });
      expect(d.body.today).toMatchObject({ status: 'present', classTitle: 'تکواندو نونهالان · گروه آ', start: '00:00' });
      expect(d.body.week).toMatchObject({ attended: 1, total: 1, progressDelta: 12, newBadges: 0 });
      expect(d.body.coach).toMatchObject({ id: coach.id, name: 'علی رضایی' });

      for (const sub of ['dashboard', 'attendance', 'progress', 'badges']) {
        const r = await t.http().get(`/api/v1/parent/children/${sara.id}/${sub}`).set(auth(otherParent.token)).expect(404);
        expect(r.body.code).toBe('CHILD_NOT_FOUND');
      }
      await t.http().get(`/api/v1/parent/children/${amir.id}/dashboard`).set(auth(parent.token)).expect(404);
      expect((await t.http().get(`/api/v1/parent/children/${sara.id}/progress`).set(auth(parent.token)).expect(200)).body[0].value).toBe(12);

      await eventually(async () => {
        const n = await t.http().get('/api/v1/notifications').set(auth(parent.token)).expect(200);
        const a = n.body.items.find((i: any) => i.type === 'attendance_recorded');
        expect(a.title).toBe('سارا امروز سر کلاس حاضر بود');
      });
    });

    it('unlinks a child', async () => {
      await linkParent();
      await t.http().delete(`/api/v1/parent/children/${sara.id}`).set(auth(parent.token)).expect(204);
      expect((await t.http().get('/api/v1/parent/children').set(auth(parent.token))).body).toEqual([]);
      await t.http().delete(`/api/v1/parent/children/${sara.id}`).set(auth(parent.token)).expect(404);
    });

    it('only parents can use /parent routes', async () => {
      await t.http().get('/api/v1/parent/children').set(auth(sara.token)).expect(403);
      await t.http().post('/api/v1/student/parent-link-code').set(auth(parent.token)).expect(403);
    });
  });
});
