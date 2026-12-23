import { nationalIdFor } from './helpers.js';
import { Types } from 'mongoose';
import { createTestApp, TestApp } from './test-app.js';
import { makeCoach, makeStudent, makeParent, auth, eventually } from './training-helpers.js';
import { SMS_PROVIDER, SmsProvider } from '../src/sms/sms.provider.js';
import { COACH_ADD_STUDENT_DAILY_LIMIT } from '../src/training/coach-students.service.js';

type U = { id: string; token: string };

describe('coach adds own students (POST /coach/students)', () => {
  let t: TestApp;
  let coach: U;
  let other: U;
  beforeAll(async () => {
    t = await createTestApp();
  });
  afterAll(async () => {
    await t.close();
  });
  beforeEach(async () => {
    vi.restoreAllMocks();
    await t.reset();
    coach = await makeCoach(t, '09121600001', '4218');
    other = await makeCoach(t, '09121600002', '5218', 'مهدی', 'کریمی');
  });

  const body = (over: Record<string, unknown> = {}) => ({ firstName: 'نیما', lastName: 'احمدی', mobile: '۰۹۱۲۱۶۰۰۰۱۱', nationalId: '0084575948', birthDate: '2012-04-12', ...over });
  const add = (b: Record<string, unknown>, token = coach.token) => t.http().post('/api/v1/coach/students').set(auth(token)).send(b);
  const roster = async (token = coach.token) => (await t.http().get('/api/v1/coach/students').set(auth(token)).expect(200)).body as { id: string; name: string }[];

  it('creates an approved student account linked to the coach, texts them how to sign in, and lists them', async () => {
    const texts: [string, string][] = [];
    vi.spyOn(t.app.get<SmsProvider>(SMS_PROVIDER), 'sendText').mockImplementation(async (m, x) => {
      texts.push([m, x]);
    });
    const r = await add(body()).expect(201);
    expect(r.body).toMatchObject({ name: 'نیما احمدی', created: true });
    expect((await roster()).map((s) => s.name)).toEqual(['نیما احمدی']);
    const user = await t.mongo.collection('users').findOne({ mobile: '09121600011' });
    expect(user?.roles).toEqual([expect.objectContaining({ role: 'student', status: 'approved' })]);
    expect(user?.passwordHash).toBeUndefined();
    // The student can sign in with a one-time code (the account exists).
    await t.http().post('/api/v1/auth/otp/request').send({ mobile: '09121600011', purpose: 'login' }).expect(204);
    await eventually(async () => expect(texts).toHaveLength(1));
    expect(texts[0][0]).toBe('09121600011');
    expect(texts[0][1]).toContain('علی رضایی');
  });

  it('never changes an existing account: a non-student must apply with the coach code; a student gets an invitation (consent)', async () => {
    await makeStudent(t, '09121600031', coach.id);
    const otherStudent = await makeStudent(t, '09121600032', other.id);
    const parent = await makeParent(t, '09121600021');
    // Rejected student applicant: an admin decision a coach must not override.
    await t.mongo.collection('applications').insertOne({
      userId: new Types.ObjectId(parent.id), role: 'student', status: 'rejected', open: false,
      trackingCode: '99998', data: {}, searchName: 'x', items: [], history: [], submittedAt: new Date(),
    });
    expect((await add(body({ mobile: '09121600031' })).expect(409)).body.code).toBe('ALREADY_YOUR_STUDENT');
    const r = await add(body({ mobile: '09121600021' })).expect(409);
    expect(r.body.code).toBe('HAS_ACCOUNT');
    expect(r.body.message).toContain('۴۲۱۸'); // the coach code to apply with
    // Another coach's student: invited, not added (they must accept).
    // The invite needs the national id that student registered with, and echoes only the name the coach typed.
    expect((await add(body({ mobile: '09121600032', nationalId: nationalIdFor('09121600032') })).expect(201)).body).toEqual({ id: otherStudent.id, name: 'نیما احمدی', invited: true });
    expect((await roster()).map((s) => s.id)).not.toContain(otherStudent.id);
    const before = await t.mongo.collection('users').findOne({ _id: new Types.ObjectId(parent.id) });
    expect(before?.roles.map((x: { role: string }) => x.role)).toEqual(['parent']);
    expect(await t.mongo.collection('applications').countDocuments({ userId: new Types.ObjectId(parent.id), status: 'approved', role: 'student' })).toBe(0);
  });

  it('two coaches adding the same new number at once create one account; the other gets HAS_ACCOUNT', async () => {
    const [a, b2] = await Promise.all([add(body()), add(body(), other.token)]);
    expect([a.status, b2.status].sort()).toEqual([201, 409]);
    expect(await t.mongo.collection('users').countDocuments({ mobile: '09121600011' })).toBe(1);
    expect(await t.mongo.collection('applications').countDocuments({ role: 'student', 'data.addedByCoach': true })).toBe(1);
  });

  it('validates the input and refuses the coach’s own number', async () => {
    expect((await add(body({ nationalId: '1234567890' })).expect(400)).body.code).toBe('VALIDATION_ERROR');
    expect((await add(body({ mobile: '12345' })).expect(400)).body.code).toBe('VALIDATION_ERROR');
    expect((await add(body({ firstName: '' })).expect(400)).body.code).toBe('VALIDATION_ERROR');
    expect((await add(body({ mobile: '09121600001' })).expect(409)).body.code).toBe('CANNOT_ADD_SELF');
  });

  it('only coaches may add students', async () => {
    const parent = await makeParent(t, '09121600041');
    await add(body(), parent.token).expect(403);
    await t.http().post('/api/v1/coach/students').send(body()).expect(401);
  });

  it(`limits a coach to ${COACH_ADD_STUDENT_DAILY_LIMIT} additions a day (no SMS flooding)`, async () => {
    await t.redis.set(`coach-add-student:${coach.id}`, String(COACH_ADD_STUDENT_DAILY_LIMIT), 'EX', 3600);
    expect((await add(body()).expect(429)).body.code).toBe('TOO_MANY_REQUESTS');
    // Lookups of existing numbers count too, so the endpoint is not an unlimited «does this number have an account?» check.
    await makeParent(t, '09121600051');
    expect((await add(body({ mobile: '09121600051' })).expect(429)).body.code).toBe('TOO_MANY_REQUESTS');
  });
});
