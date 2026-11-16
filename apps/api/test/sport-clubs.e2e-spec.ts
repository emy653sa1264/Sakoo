import { createTestApp, TestApp } from './test-app.js';
import { adminLogin, auth, coachInput, login, createUser, studentInput, uploadFile, NID, nationalIdFor } from './helpers.js';

/** Registers `mobile` with `input` through the API and has the super admin approve it. */
async function approved(t: TestApp, admin: string, mobile: string, input: (token: string) => Promise<Record<string, unknown>>) {
  await createUser(t, mobile);
  const token = (await login(t, mobile)).token;
  const sub = await t.http().post('/api/v1/registrations').set(auth(token)).send({ ...(await input(token)), nationalId: nationalIdFor(mobile) }).expect(201);
  await t.http().post(`/api/v1/admin/registrations/${sub.body.id}/approve`).set(auth(admin)).expect(200);
  const me = await t.http().get('/api/v1/auth/me').set(auth(token)).expect(200);
  return { token, id: me.body.id as string, coachCode: me.body.roles.find((r: { coachCode?: string }) => r.coachCode)?.coachCode as string | undefined };
}

/** The invited coach accepts every pending club invite (consent step). */
async function acceptAll(t: TestApp, coachToken: string) {
  const invites = await t.http().get('/api/v1/coach/club-invites').set(auth(coachToken)).expect(200);
  for (const i of invites.body as { clubId: string }[]) {
    await t.http().post(`/api/v1/coach/club-invites/${i.clubId}/accept`).set(auth(coachToken)).expect(200);
  }
}

const clubManager = (t: TestApp, provinceId = 'fars', cityId = 'fars-shiraz') => async (token: string) => ({
  role: 'club_manager', firstName: 'رضا', lastName: 'آرین', nationalId: NID[2], termsAccepted: true,
  photoFileId: await uploadFile(t, token, 'photo'), licenseFileId: await uploadFile(t, token, 'document'), provinceId, cityId,
});
const legalEntity = (t: TestApp, provinceId = 'fars', cityId = 'fars-shiraz') => async (token: string) => ({
  role: 'legal_entity', firstName: 'مریم', lastName: 'شریفی', nationalId: NID[3], termsAccepted: true,
  photoFileId: await uploadFile(t, token, 'photo'), organizationName: 'هیئت تکواندو استان فارس', position: 'رئیس هیئت',
  appointmentFileId: await uploadFile(t, token, 'document'), provinceId, cityId,
});

const PROFILE = {
  name: 'باشگاه آرین',
  provinceId: 'fars',
  cityId: 'fars-shiraz',
  address: 'شیراز، بلوار چمران',
  phone: '۰۷۱۳۶۲۰۰۰۰۰',
  disciplines: ['taekwondo', 'wushu'],
  description: 'باشگاه تخصصی رزمی',
};

describe('club manager: profile and roster', () => {
  let t: TestApp;
  let admin: string;
  let manager: { token: string; id: string };
  let coach: { token: string; id: string; coachCode?: string };
  let student: { token: string; id: string };
  beforeAll(async () => { t = await createTestApp(); });
  afterAll(async () => { await t.close(); });
  beforeEach(async () => {
    await t.reset();
    admin = (await adminLogin(t)).token;
    manager = await approved(t, admin, '09121000001', clubManager(t));
    coach = await approved(t, admin, '09121000002', (tk) => coachInput(t, tk));
    student = await approved(t, admin, '09121000003', (tk) => studentInput(t, tk, coach.coachCode!));
  });

  const acceptInvite = (tk: string) => acceptAll(t, tk);
  const putProfile = (body: unknown = PROFILE, tk = manager.token) => t.http().put('/api/v1/club/profile').set(auth(tk)).send(body as object);

  it('profile is 404 until created; PUT creates then updates it', async () => {
    const none = await t.http().get('/api/v1/club/profile').set(auth(manager.token)).expect(404);
    expect(none.body.code).toBe('CLUB_PROFILE_NOT_FOUND');
    const created = await putProfile().expect(200);
    expect(created.body).toMatchObject({
      name: 'باشگاه آرین', provinceName: 'فارس', cityName: 'شیراز', phone: '07136200000',
      disciplines: [{ id: 'taekwondo', name: 'تکواندو' }, { id: 'wushu', name: 'ووشو' }], coachCount: 0, studentCount: 0,
    });
    await putProfile({ ...PROFILE, name: 'باشگاه آرین شیراز' }).expect(200);
    const got = await t.http().get('/api/v1/club/profile').set(auth(manager.token)).expect(200);
    expect(got.body).toMatchObject({ id: created.body.id, name: 'باشگاه آرین شیراز' });
  });

  it('validates city and discipline', async () => {
    expect((await putProfile({ ...PROFILE, cityId: 'tehran-tehran' }).expect(400)).body.code).toBe('INVALID_LOCATION');
    expect((await putProfile({ ...PROFILE, disciplines: ['chess'] }).expect(400)).body.code).toBe('INVALID_DISCIPLINE');
    expect((await putProfile({ ...PROFILE, name: '' }).expect(400)).body.code).toBe('VALIDATION_ERROR');
  });

  it('roster: add coach by code, list coaches and their students, remove coach', async () => {
    await putProfile().expect(200);
    await t.http().get('/api/v1/club/coaches').set(auth(manager.token)).expect(200).expect([]);
    const added = await t.http().post('/api/v1/club/coaches').set(auth(manager.token)).send({ coachCode: coach.coachCode }).expect(201);
    expect(added.body).toMatchObject({ id: coach.id, name: 'علی رضایی', coachCode: coach.coachCode, status: 'pending', studentCount: 0 });
    expect(added.body.disciplines).toEqual([{ id: 'taekwondo', name: 'تکواندو' }, { id: 'wushu', name: 'ووشو' }]);
    await acceptInvite(coach.token);
    const listed = await t.http().get('/api/v1/club/coaches').set(auth(manager.token)).expect(200);
    expect(listed.body).toEqual([expect.objectContaining({ id: coach.id, status: 'active', studentCount: 1 })]);

    const dup = await t.http().post('/api/v1/club/coaches').set(auth(manager.token)).send({ coachCode: coach.coachCode }).expect(409);
    expect(dup.body.code).toBe('COACH_ALREADY_IN_CLUB');
    const unknown = await t.http().post('/api/v1/club/coaches').set(auth(manager.token)).send({ coachCode: '0000' }).expect(404);
    expect(unknown.body.code).toBe('COACH_NOT_FOUND');

    const students = await t.http().get('/api/v1/club/students').set(auth(manager.token)).expect(200);
    expect(students.body).toEqual([expect.objectContaining({ id: student.id, name: 'سارا محمدی', coachId: coach.id, coachName: 'علی رضایی' })]);
    const filtered = await t.http().get('/api/v1/club/students?q=امیر').set(auth(manager.token)).expect(200);
    expect(filtered.body).toEqual([]);
    const byQ = await t.http().get(`/api/v1/club/students?q=${encodeURIComponent('سارا')}&coachId=${coach.id}`).set(auth(manager.token)).expect(200);
    expect(byQ.body).toHaveLength(1);

    const profile = await t.http().get('/api/v1/club/profile').set(auth(manager.token)).expect(200);
    expect(profile.body).toMatchObject({ coachCount: 1, studentCount: 1 });

    await t.http().delete(`/api/v1/club/coaches/${coach.id}`).set(auth(manager.token)).expect(204);
    await t.http().delete(`/api/v1/club/coaches/${coach.id}`).set(auth(manager.token)).expect(404);
    expect((await t.http().get('/api/v1/club/students').set(auth(manager.token)).expect(200)).body).toEqual([]);
  });

  it('adding a coach by code is only an invitation: no student data until the coach accepts', async () => {
    await putProfile().expect(200);
    await t.http().post('/api/v1/club/coaches').set(auth(manager.token)).send({ coachCode: coach.coachCode }).expect(201);
    // Before consent the manager sees the invite, but none of the coach's students.
    expect((await t.http().get('/api/v1/club/students').set(auth(manager.token)).expect(200)).body).toEqual([]);
    expect((await t.http().get('/api/v1/club/profile').set(auth(manager.token)).expect(200)).body).toMatchObject({ coachCount: 0, studentCount: 0 });

    const invites = await t.http().get('/api/v1/coach/club-invites').set(auth(coach.token)).expect(200);
    expect(invites.body).toEqual([expect.objectContaining({ name: 'باشگاه آرین', cityName: 'شیراز' })]);
    const clubId = invites.body[0].clubId as string;
    // Only the invited coach can answer; others get 404.
    const otherCoach = await approved(t, admin, '09121000011', (tk) => coachInput(t, tk));
    await t.http().post(`/api/v1/coach/club-invites/${clubId}/accept`).set(auth(otherCoach.token)).expect(404);
    await t.http().post(`/api/v1/coach/club-invites/${clubId}/accept`).set(auth(student.token)).expect(403);

    await t.http().post(`/api/v1/coach/club-invites/${clubId}/decline`).set(auth(coach.token)).expect(204);
    expect((await t.http().get('/api/v1/club/coaches').set(auth(manager.token)).expect(200)).body).toEqual([]);
    const gone = await t.http().post(`/api/v1/coach/club-invites/${clubId}/accept`).set(auth(coach.token)).expect(404);
    expect(gone.body.code).toBe('CLUB_INVITE_NOT_FOUND');
    expect((await t.http().get('/api/v1/club/students').set(auth(manager.token)).expect(200)).body).toEqual([]);

    // A fresh invite, accepted, exposes the roster.
    await t.http().post('/api/v1/club/coaches').set(auth(manager.token)).send({ coachCode: coach.coachCode }).expect(201);
    await t.http().post(`/api/v1/coach/club-invites/${clubId}/accept`).set(auth(coach.token)).expect(200);
    expect((await t.http().get('/api/v1/club/students').set(auth(manager.token)).expect(200)).body).toHaveLength(1);
    expect((await t.http().get('/api/v1/coach/club-invites').set(auth(coach.token)).expect(200)).body).toEqual([]);
  });

  it('a pending invite can be withdrawn by the manager', async () => {
    await putProfile().expect(200);
    await t.http().post('/api/v1/club/coaches').set(auth(manager.token)).send({ coachCode: coach.coachCode }).expect(201);
    await t.http().delete(`/api/v1/club/coaches/${coach.id}`).set(auth(manager.token)).expect(204);
    expect((await t.http().get('/api/v1/coach/club-invites').set(auth(coach.token)).expect(200)).body).toEqual([]);
  });

  it('roster endpoints need a profile first', async () => {
    const r = await t.http().post('/api/v1/club/coaches').set(auth(manager.token)).send({ coachCode: coach.coachCode }).expect(404);
    expect(r.body.code).toBe('CLUB_PROFILE_NOT_FOUND');
  });

  it('only approved club managers reach /club; each sees only their own club', async () => {
    for (const tk of [coach.token, student.token, admin]) {
      await t.http().get('/api/v1/club/profile').set(auth(tk)).expect(403);
      await t.http().get('/api/v1/club/students').set(auth(tk)).expect(403);
    }
    await t.http().get('/api/v1/club/profile').expect(401);
    await putProfile().expect(200);
    await t.http().post('/api/v1/club/coaches').set(auth(manager.token)).send({ coachCode: coach.coachCode }).expect(201);
    const other = await approved(t, admin, '09121000009', clubManager(t));
    await t.http().get('/api/v1/club/profile').set(auth(other.token)).expect(404);
    await putProfile({ ...PROFILE, name: 'باشگاه دیگر' }, other.token).expect(200);
    expect((await t.http().get('/api/v1/club/coaches').set(auth(other.token)).expect(200)).body).toEqual([]);
    expect((await t.http().get('/api/v1/club/students').set(auth(other.token)).expect(200)).body).toEqual([]);
    await t.http().delete(`/api/v1/club/coaches/${coach.id}`).set(auth(other.token)).expect(404);
  });

  it('a pending club manager is refused', async () => {
    await createUser(t, '09121000010');
    const tk = (await login(t, '09121000010')).token;
    await t.http().post('/api/v1/registrations').set(auth(tk)).send({ ...(await clubManager(t)(tk)), nationalId: nationalIdFor('09121000010') }).expect(201);
    await t.http().get('/api/v1/club/profile').set(auth(tk)).expect(403);
  });
});

describe('legal entity: clubs in their province', () => {
  let t: TestApp;
  let admin: string;
  let org: { token: string };
  let farsClubId: string;
  let tehranClubId: string;
  beforeAll(async () => { t = await createTestApp(); });
  afterAll(async () => { await t.close(); });
  beforeEach(async () => {
    await t.reset();
    admin = (await adminLogin(t)).token;
    org = await approved(t, admin, '09122000001', legalEntity(t));
    const coach = await approved(t, admin, '09122000002', (tk) => coachInput(t, tk));
    await approved(t, admin, '09122000003', (tk) => studentInput(t, tk, coach.coachCode!));
    await approved(t, admin, '09122000004', (tk) => studentInput(t, tk, coach.coachCode!, { firstName: 'امیرعلی', lastName: 'کاظمی' }));
    const farsMgr = await approved(t, admin, '09122000005', clubManager(t));
    farsClubId = (await t.http().put('/api/v1/club/profile').set(auth(farsMgr.token)).send(PROFILE).expect(200)).body.id;
    await t.http().post('/api/v1/club/coaches').set(auth(farsMgr.token)).send({ coachCode: coach.coachCode }).expect(201);
    await acceptAll(t, coach.token);
    const tehranMgr = await approved(t, admin, '09122000006', clubManager(t, 'tehran', 'tehran-tehran'));
    tehranClubId = (
      await t.http().put('/api/v1/club/profile').set(auth(tehranMgr.token))
        .send({ ...PROFILE, name: 'باشگاه تهران', provinceId: 'tehran', cityId: 'tehran-tehran' }).expect(200)
    ).body.id;
  });

  it('summary covers only the org province', async () => {
    const r = await t.http().get('/api/v1/org/summary').set(auth(org.token)).expect(200);
    expect(r.body).toEqual({
      organizationName: 'هیئت تکواندو استان فارس', provinceId: 'fars', provinceName: 'فارس', clubCount: 1, coachCount: 1, studentCount: 2,
    });
  });

  it('lists clubs in province with counts; filters by city and name', async () => {
    const r = await t.http().get('/api/v1/org/clubs').set(auth(org.token)).expect(200);
    expect(r.body).toEqual([
      expect.objectContaining({ id: farsClubId, name: 'باشگاه آرین', cityName: 'شیراز', managerName: 'رضا آرین', coachCount: 1, studentCount: 2 }),
    ]);
    expect((await t.http().get('/api/v1/org/clubs?cityId=fars-shiraz').set(auth(org.token)).expect(200)).body).toHaveLength(1);
    expect((await t.http().get(`/api/v1/org/clubs?q=${encodeURIComponent('تهران')}`).set(auth(org.token)).expect(200)).body).toEqual([]);
  });

  it('club detail shows coaches but no student personal data; other provinces are 404', async () => {
    const r = await t.http().get(`/api/v1/org/clubs/${farsClubId}`).set(auth(org.token)).expect(200);
    expect(r.body).toMatchObject({ id: farsClubId, studentCount: 2, coaches: [expect.objectContaining({ name: 'علی رضایی', studentCount: 2 })] });
    expect(JSON.stringify(r.body)).not.toContain('سارا');
    const x = await t.http().get(`/api/v1/org/clubs/${tehranClubId}`).set(auth(org.token)).expect(404);
    expect(x.body.code).toBe('CLUB_NOT_FOUND');
    await t.http().get('/api/v1/org/clubs/garbage').set(auth(org.token)).expect(404);
  });

  it('only approved legal entities reach /org', async () => {
    const mgr = (await login(t, '09122000005')).token;
    await t.http().get('/api/v1/org/clubs').set(auth(mgr)).expect(403);
    await t.http().get('/api/v1/org/summary').set(auth(admin)).expect(403);
    await t.http().get('/api/v1/org/summary').expect(401);
  });
});
