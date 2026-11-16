import { createTestApp, TestApp } from './test-app.js';
import { newUser, coachInput, studentInput, adminLogin, auth, uploadFile, NID } from './helpers.js';

describe('admin registrations', () => {
  let t: TestApp;
  let admin: string;
  let coach: string;
  beforeAll(async () => { t = await createTestApp(); });
  afterAll(async () => { await t.close(); });
  beforeEach(async () => {
    await t.reset();
    admin = (await adminLogin(t)).token;
    coach = await newUser(t, '09120000001');
  });

  const A = '/api/v1/admin/registrations';
  const submitCoach = async (token = coach, over: Record<string, unknown> = {}) =>
    (await t.http().post('/api/v1/registrations').set(auth(token)).send(await coachInput(t, token, over)).expect(201)).body
      .id as string;

  it('non-admin gets 403', async () => {
    const r = await t.http().get(A).set(auth(coach)).expect(403);
    expect(r.body.code).toBe('FORBIDDEN');
  });

  it('lists the pending queue with counts and row fields', async () => {
    await submitCoach();
    const res = await t.http().get(A).query({ status: 'pending' }).set(auth(admin)).expect(200);
    expect(res.body.total).toBe(1);
    expect(res.body.counts).toEqual({ pending: 1, correction_required: 0, approved: 0, rejected: 0 });
    expect(res.body.items[0]).toMatchObject({
      name: 'علی رضایی', role: 'coach', city: 'شیراز', docsProvided: 2, docsRequired: 2, status: 'pending',
    });
    expect(res.body.items[0].trackingCode).toMatch(/^[0-9]{5}$/);
    expect(typeof res.body.items[0].waitingHours).toBe('number');
  });

  it('searches by name, tracking code and national id; filters by role', async () => {
    const id = await submitCoach();
    const detail = await t.http().get(`${A}/${id}`).set(auth(admin)).expect(200);
    for (const q of ['رضايي', detail.body.trackingCode, NID[0]]) {
      const r = await t.http().get(A).query({ q }).set(auth(admin)).expect(200);
      expect(r.body.total).toBe(1);
    }
    const none = await t.http().get(A).query({ role: 'student' }).set(auth(admin)).expect(200);
    expect(none.body.total).toBe(0);
  });

  it('detail includes file metadata', async () => {
    const id = await submitCoach();
    const r = await t.http().get(`${A}/${id}`).set(auth(admin)).expect(200);
    expect(r.body.files).toHaveLength(2);
    expect(r.body.files[0]).toHaveProperty('mime');
    expect(r.body.provinceName).toBe('فارس');
  });

  it('approve coach → role approved with unique 4-digit coach code', async () => {
    const id = await submitCoach();
    await t.http().post(`${A}/${id}/approve`).set(auth(admin)).expect(200);
    const me = await t.http().get('/api/v1/auth/me').set(auth(coach)).expect(200);
    expect(me.body.roles[0]).toMatchObject({ role: 'coach', status: 'approved' });
    expect(me.body.roles[0].coachCode).toMatch(/^[0-9]{4}$/);
    expect(me.body.activeRole).toBe('coach');
  });

  it('approved coach code works for student signup', async () => {
    const id = await submitCoach();
    await t.http().post(`${A}/${id}/approve`).set(auth(admin)).expect(200);
    const code = (await t.http().get('/api/v1/auth/me').set(auth(coach))).body.roles[0].coachCode;
    const student = await newUser(t, '09120000003');
    await t.http().post('/api/v1/registrations').set(auth(student)).send(await studentInput(t, student, code)).expect(201);
  });

  it('reject requires a reason', async () => {
    const id = await submitCoach();
    const r = await t.http().post(`${A}/${id}/reject`).set(auth(admin)).send({}).expect(400);
    expect(r.body.code).toBe('REASON_REQUIRED');
    await t.http().post(`${A}/${id}/reject`).set(auth(admin)).send({ message: 'مدرک مربیگری معتبر نیست.' }).expect(200);
    const me = await t.http().get('/api/v1/auth/me').set(auth(coach)).expect(200);
    expect(me.body.roles[0].status).toBe('rejected');
  });

  it('rejected applicant may apply again', async () => {
    const id = await submitCoach();
    await t.http().post(`${A}/${id}/reject`).set(auth(admin)).send({ message: 'مدرک مربیگری معتبر نیست.' }).expect(200);
    await submitCoach();
  });

  it('request-correction flags only listed items; owner fixes; back in queue', async () => {
    const id = await submitCoach();
    await t.http().post(`${A}/${id}/request-correction`).set(auth(admin)).send({ message: 'تصویر گواهی خوانا نیست.', items: [] }).expect(400);
    await t.http()
      .post(`${A}/${id}/request-correction`)
      .set(auth(admin))
      .send({ message: 'تصویر گواهی مربیگری خوانا نیست.', items: [{ key: 'certificate', note: 'اسکن رنگی' }] })
      .expect(200);
    const mine = (await t.http().get('/api/v1/registrations/mine').set(auth(coach))).body[0];
    expect(mine.status).toBe('correction_required');
    expect(mine.adminMessage).toBe('تصویر گواهی مربیگری خوانا نیست.');
    const byKey = Object.fromEntries(mine.items.map((i: { key: string; status: string }) => [i.key, i.status]));
    expect(byKey).toEqual({ personal: 'ok', photo: 'ok', certificate: 'rejected' });

    const newCert = await uploadFile(t, coach, 'document');
    const patched = await t.http().patch(`/api/v1/registrations/${id}`).set(auth(coach)).send({ certificateFileId: newCert }).expect(200);
    expect(patched.body.status).toBe('pending');
    const items = Object.fromEntries(patched.body.items.map((i: { key: string; status: string }) => [i.key, i.status]));
    expect(items).toEqual({ personal: 'ok', photo: 'ok', certificate: 'pending' });

    const q = await t.http().get(A).query({ status: 'pending' }).set(auth(admin)).expect(200);
    expect(q.body.total).toBe(1);
  });

  it('changing an already-ok item during correction sends it back to review', async () => {
    const id = await submitCoach();
    await t.http()
      .post(`${A}/${id}/request-correction`)
      .set(auth(admin))
      .send({ message: 'تصویر گواهی مربیگری خوانا نیست.', items: [{ key: 'certificate' }] })
      .expect(200);
    const patched = await t.http()
      .patch(`/api/v1/registrations/${id}`)
      .set(auth(coach))
      .send({ certificateFileId: await uploadFile(t, coach, 'document'), photoFileId: await uploadFile(t, coach, 'photo'), lastName: 'رضایی‌نژاد' })
      .expect(200);
    const items = Object.fromEntries(patched.body.items.map((i: { key: string; status: string }) => [i.key, i.status]));
    expect(items).toEqual({ personal: 'pending', photo: 'pending', certificate: 'pending' });
  });

  it('deciding twice → 409 NOT_PENDING', async () => {
    const id = await submitCoach();
    await t.http().post(`${A}/${id}/approve`).set(auth(admin)).expect(200);
    const r = await t.http().post(`${A}/${id}/approve`).set(auth(admin)).expect(409);
    expect(r.body.code).toBe('NOT_PENDING');
  });

  it('counts reflect each status', async () => {
    const a = await submitCoach();
    const u2 = await newUser(t, '09120000002');
    const b = await submitCoach(u2, { nationalId: NID[2] });
    const u3 = await newUser(t, '09120000004');
    await submitCoach(u3, { nationalId: NID[3] });
    await t.http().post(`${A}/${a}/approve`).set(auth(admin)).expect(200);
    await t.http().post(`${A}/${b}/reject`).set(auth(admin)).send({ message: 'مدارک ناقص و نامعتبر است.' }).expect(200);
    const r = await t.http().get(A).set(auth(admin)).expect(200);
    expect(r.body.counts).toEqual({ pending: 1, correction_required: 0, approved: 1, rejected: 1 });
  });

  it('stats for the KPI cards', async () => {
    const a = await submitCoach();
    await t.http().post(`${A}/${a}/approve`).set(auth(admin)).expect(200);
    const u2 = await newUser(t, '09120000002');
    await submitCoach(u2, { nationalId: NID[2] });
    const s = await t.http().get(`${A}/stats`).set(auth(admin)).expect(200);
    expect(s.body).toMatchObject({ pending: 1, pendingOver48h: 0, approvedToday: 1, awaitingCorrection: 0, unreadableDocs: 0 });
    expect(s.body.byRoleThisWeek.coach).toBe(2);
    expect(typeof s.body.avgReviewMinutes).toBe('number');
  });

  it('unknown id → 404', async () => {
    await t.http().get(`${A}/507f1f77bcf86cd799439011`).set(auth(admin)).expect(404);
  });
});
