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

  const body = (over: Record<string, unknown> = {}) => ({ firstName: 'نیما', lastName: 'احمدی', mobile: '۰۹۱۲۱۶۰۰۰۱۱', nationalId: '0084575948', ...over });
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

  it('adds the student role to an existing account that has another role', async () => {
    const parent = await makeParent(t, '09121600021');
    const r = await add(body({ mobile: '09121600021' })).expect(201);
    expect(r.body).toMatchObject({ id: parent.id, created: false });
    expect((await roster()).map((s) => s.id)).toEqual([parent.id]);
    const user = await t.mongo.collection('users').findOne({ _id: new Types.ObjectId(parent.id) });
    expect(user?.roles.map((x: { role: string; status: string }) => `${x.role}:${x.status}`).sort()).toEqual(['parent:approved', 'student:approved']);
  });

  it('refuses a number that is already a student — of this coach or of another', async () => {
    await makeStudent(t, '09121600031', coach.id);
    await makeStudent(t, '09121600032', other.id);
    expect((await add(body({ mobile: '09121600031' })).expect(409)).body.code).toBe('ALREADY_YOUR_STUDENT');
    expect((await add(body({ mobile: '09121600032' })).expect(409)).body.code).toBe('STUDENT_ALREADY_REGISTERED');
    // A student application still waiting for review also counts.
    const pending = await makeParent(t, '09121600033');
    await t.mongo.collection('applications').insertOne({
      userId: new Types.ObjectId(pending.id), role: 'student', status: 'pending', open: true,
      trackingCode: '99999', data: {}, searchName: 'x', items: [], history: [], submittedAt: new Date(),
    });
    expect((await add(body({ mobile: '09121600033' })).expect(409)).body.code).toBe('STUDENT_ALREADY_REGISTERED');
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
  });
});
