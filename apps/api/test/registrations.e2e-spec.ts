import { createTestApp, TestApp } from './test-app.js';
import { newUser, coachInput, studentInput, uploadFile, auth, forceApproveCoach, NID } from './helpers.js';

describe('registrations', () => {
  let t: TestApp;
  let coach: string;
  beforeAll(async () => { t = await createTestApp(); });
  afterAll(async () => { await t.close(); });
  beforeEach(async () => {
    await t.reset();
    coach = await newUser(t, '09120000001');
  });

  const submit = (token: string, body: object) => t.http().post('/api/v1/registrations').set(auth(token)).send(body);

  async function approvedCoach(code = '4218') {
    const res = await submit(coach, await coachInput(t, coach)).expect(201);
    await forceApproveCoach(t, res.body.id, code);
    return res.body.id as string;
  }

  it('coach submits → 201 pending with 5-digit tracking code; user role pending', async () => {
    const res = await submit(coach, await coachInput(t, coach)).expect(201);
    expect(res.body.status).toBe('pending');
    expect(res.body.trackingCode).toMatch(/^[0-9]{5}$/);
    const me = await t.http().get('/api/v1/auth/me').set(auth(coach)).expect(200);
    expect(me.body.roles).toEqual([{ role: 'coach', status: 'pending' }]);
    expect(me.body.firstName).toBe('علی');
  });

  it('normalizes Arabic letters in names', async () => {
    await submit(coach, await coachInput(t, coach, { firstName: 'علي', lastName: 'رضايي' })).expect(201);
    const mine = await t.http().get('/api/v1/registrations/mine').set(auth(coach)).expect(200);
    expect(mine.body[0].data.lastName).toBe('رضایی');
  });

  it('duplicate application for the same role → 409 APPLICATION_EXISTS', async () => {
    await submit(coach, await coachInput(t, coach)).expect(201);
    const res = await submit(coach, await coachInput(t, coach)).expect(409);
    expect(res.body.code).toBe('APPLICATION_EXISTS');
  });

  it('already approved role → 409 ROLE_ALREADY_APPROVED', async () => {
    await approvedCoach();
    const res = await submit(coach, await coachInput(t, coach)).expect(409);
    expect(res.body.code).toBe('ROLE_ALREADY_APPROVED');
  });

  it('file uploaded by another user → 400 FILE_NOT_OWNED', async () => {
    const other = await newUser(t, '09120000002');
    const foreign = await uploadFile(t, other, 'photo');
    const res = await submit(coach, await coachInput(t, coach, { photoFileId: foreign })).expect(400);
    expect(res.body.code).toBe('FILE_NOT_OWNED');
  });

  it('city outside province → 422 INVALID_LOCATION; unknown discipline → 422 INVALID_DISCIPLINE', async () => {
    const r1 = await submit(coach, await coachInput(t, coach, { cityId: 'tehran-tehran' })).expect(422);
    expect(r1.body.code).toBe('INVALID_LOCATION');
    const r2 = await submit(coach, await coachInput(t, coach, { disciplines: ['chess'] })).expect(422);
    expect(r2.body.code).toBe('INVALID_DISCIPLINE');
  });

  it('invalid national id → 400 VALIDATION_ERROR', async () => {
    const res = await submit(coach, await coachInput(t, coach, { nationalId: '1111111111' })).expect(400);
    expect(res.body.code).toBe('VALIDATION_ERROR');
  });

  it('student with unknown coach code → 422; with approved coach code (Persian digits) → 201', async () => {
    const student = await newUser(t, '09120000003');
    const r = await submit(student, await studentInput(t, student, '9999')).expect(422);
    expect(r.body.code).toBe('COACH_NOT_FOUND');
    await approvedCoach('4218');
    await submit(student, await studentInput(t, student, '۴۲۱۸')).expect(201);
  });

  it('student cannot use the code of a coach who is still pending', async () => {
    await submit(coach, await coachInput(t, coach)).expect(201);
    await t.mongo.collection('users').updateOne({ mobile: '09120000001' }, { $set: { 'roles.0.coachCode': '4218' } });
    const student = await newUser(t, '09120000003');
    await submit(student, await studentInput(t, student, '4218')).expect(422);
  });

  it('coach search finds approved coaches by Arabic-spelled name and hides pending ones', async () => {
    await approvedCoach('4218');
    const pending = await newUser(t, '09120000004');
    await submit(pending, await coachInput(t, pending, { lastName: 'رضایی‌فر', nationalId: NID[2] })).expect(201);
    const searcher = await newUser(t, '09120000005');
    const res = await t.http().get('/api/v1/coaches/search').query({ q: 'علي' }).set(auth(searcher)).expect(200);
    expect(res.body).toHaveLength(1);
    expect(res.body[0]).toMatchObject({ name: 'علی رضایی', coachCode: '4218', city: 'شیراز', verified: true });
    expect(res.body[0].disciplines).toEqual(['تکواندو', 'ووشو']);
  });

  it('coach search filters by discipline and city', async () => {
    await approvedCoach('4218');
    const searcher = await newUser(t, '09120000005');
    const hit = await t.http().get('/api/v1/coaches/search').query({ disciplineId: 'wushu', cityId: 'fars-shiraz' }).set(auth(searcher)).expect(200);
    expect(hit.body).toHaveLength(1);
    const miss = await t.http().get('/api/v1/coaches/search').query({ disciplineId: 'judo' }).set(auth(searcher)).expect(200);
    expect(miss.body).toHaveLength(0);
  });

  it('regex characters in q are treated literally', async () => {
    await approvedCoach('4218');
    const searcher = await newUser(t, '09120000005');
    const res = await t.http().get('/api/v1/coaches/search').query({ q: '.*(' }).set(auth(searcher)).expect(200);
    expect(res.body).toEqual([]);
  });

  it('PATCH on a pending application → 409 NOT_EDITABLE', async () => {
    const { body } = await submit(coach, await coachInput(t, coach)).expect(201);
    const res = await t.http().patch(`/api/v1/registrations/${body.id}`).set(auth(coach)).send({ firstName: 'رضا' }).expect(409);
    expect(res.body.code).toBe('NOT_EDITABLE');
  });

  it('GET /registrations/mine returns items and history', async () => {
    await submit(coach, await coachInput(t, coach)).expect(201);
    const res = await t.http().get('/api/v1/registrations/mine').set(auth(coach)).expect(200);
    expect(res.body).toHaveLength(1);
    expect(res.body[0].history).toEqual([expect.objectContaining({ status: 'pending' })]);
    expect(res.body[0].items.map((i: { key: string }) => i.key).sort()).toEqual(['certificate', 'personal', 'photo']);
  });
});
