import { createTestApp, TestApp } from './test-app.js';
import { newUser, coachInput, studentInput, adminLogin, auth } from './helpers.js';
import { makeCoach, eventually } from './training-helpers.js';
import { NotificationsService } from '../src/notifications/notifications.service.js';

describe('notifications', () => {
  let t: TestApp;
  beforeAll(async () => { t = await createTestApp(); });
  afterAll(async () => { await t.close(); });
  beforeEach(async () => { await t.reset(); });

  const N = '/api/v1/notifications';

  it('requires auth', async () => {
    await t.http().get(N).expect(401);
  });

  it('lists own notifications newest first, counts unread, marks read', async () => {
    const a = await makeCoach(t, '09121111111', '1111');
    const b = await makeCoach(t, '09121111112', '1112', 'نرگس', 'توکلی');
    const svc = t.app.get(NotificationsService);
    await svc.notify(a.id, { type: 'badge_awarded', title: 'اول' });
    await new Promise((r) => setTimeout(r, 5));
    await svc.notify(a.id, { type: 'badge_awarded', title: 'دوم', link: '/student/badges' });
    await svc.notify(b.id, { type: 'badge_awarded', title: 'مال دیگری' });

    const list = await t.http().get(N).set(auth(a.token)).expect(200);
    expect(list.body.total).toBe(2);
    expect(list.body.unreadCount).toBe(2);
    expect(list.body.items.map((x: any) => x.title)).toEqual(['دوم', 'اول']);
    expect(list.body.items[0]).toMatchObject({ type: 'badge_awarded', link: '/student/badges', read: false });

    const id = list.body.items[0].id;
    // someone else cannot mark it
    await t.http().post(`${N}/${id}/read`).set(auth(b.token)).expect(404);
    await t.http().post(`${N}/${id}/read`).set(auth(a.token)).expect(200);
    const c = await t.http().get(`${N}/unread-count`).set(auth(a.token)).expect(200);
    expect(c.body).toEqual({ count: 1 });

    const unread = await t.http().get(N).query({ unread: 'true' }).set(auth(a.token)).expect(200);
    expect(unread.body.items.map((x: any) => x.title)).toEqual(['اول']);

    await t.http().post(`${N}/read-all`).set(auth(a.token)).expect(200);
    expect((await t.http().get(`${N}/unread-count`).set(auth(a.token))).body.count).toBe(0);
    expect((await t.http().get(`${N}/unread-count`).set(auth(b.token))).body.count).toBe(1);
  });

  it('rejects a malformed id with 404', async () => {
    const a = await makeCoach(t, '09121111111', '1111');
    await t.http().post(`${N}/not-an-id/read`).set(auth(a.token)).expect(404);
  });

  it('paginates', async () => {
    const a = await makeCoach(t, '09121111111', '1111');
    const svc = t.app.get(NotificationsService);
    for (let i = 0; i < 5; i++) await svc.notify(a.id, { type: 'badge_awarded', title: `n${i}` });
    const p2 = await t.http().get(N).query({ page: 2, limit: 2 }).set(auth(a.token)).expect(200);
    expect(p2.body.items).toHaveLength(2);
    expect(p2.body.total).toBe(5);
  });

  describe('registration.status_changed listener', () => {
    it('tells the coach about a new student request, then the student about approval', async () => {
      const admin = (await adminLogin(t)).token;
      const coach = await makeCoach(t, '09121111111', '4218');
      const student = await newUser(t, '09120000011');
      const sub = await t.http().post('/api/v1/registrations').set(auth(student)).send(await studentInput(t, student, '4218')).expect(201);

      const coachList = await eventually(async () => {
        const r = await t.http().get(N).set(auth(coach.token)).expect(200);
        expect(r.body.total).toBe(1);
        return r.body;
      });
      expect(coachList.items[0]).toMatchObject({ type: 'student_request', link: '/coach/students' });
      expect(coachList.items[0].body).toContain('سارا محمدی');

      await t.http().post(`/api/v1/admin/registrations/${sub.body.id}/approve`).set(auth(admin)).expect(200);
      const mine = await eventually(async () => {
        const r = await t.http().get(N).set(auth(student)).expect(200);
        expect(r.body.total).toBe(1);
        return r.body;
      });
      expect(mine.items[0]).toMatchObject({ type: 'registration_approved', title: 'ثبت‌نام شما تأیید شد' });
    });

    it('notifies rejection and correction with the admin message', async () => {
      const admin = (await adminLogin(t)).token;
      const c1 = await newUser(t, '09120000001');
      const c2 = await newUser(t, '09120000002');
      const a1 = await t.http().post('/api/v1/registrations').set(auth(c1)).send(await coachInput(t, c1)).expect(201);
      const a2 = await t.http().post('/api/v1/registrations').set(auth(c2)).send(await coachInput(t, c2)).expect(201);
      await t.http().post(`/api/v1/admin/registrations/${a1.body.id}/reject`).set(auth(admin)).send({ message: 'مدرک مربیگری معتبر نیست.' }).expect(200);
      await t
        .http()
        .post(`/api/v1/admin/registrations/${a2.body.id}/request-correction`)
        .set(auth(admin))
        .send({ message: 'عکس واضح نیست.', items: [{ key: 'photo' }] })
        .expect(200);
      const r1 = await eventually(async () => {
        const r = await t.http().get(N).set(auth(c1)).expect(200);
        expect(r.body.total).toBe(1);
        return r.body.items[0];
      });
      expect(r1).toMatchObject({ type: 'registration_rejected' });
      expect(r1.body).toContain('مدرک مربیگری معتبر نیست.');
      const r2 = await eventually(async () => {
        const r = await t.http().get(N).set(auth(c2)).expect(200);
        expect(r.body.total).toBe(1);
        return r.body.items[0];
      });
      expect(r2).toMatchObject({ type: 'registration_correction', link: '/register/status' });
    });
  });
});
