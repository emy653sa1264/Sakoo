import { Types } from 'mongoose';
import { getModelToken } from '@nestjs/mongoose';
import { createTestApp, TestApp } from './test-app.js';
import { adminLogin, auth, createUser } from './helpers.js';
import { makeCoach, makeStudent, makeParent, classBody, eventually } from './training-helpers.js';
import { SMS_PROVIDER, SmsProvider } from '../src/sms/sms.provider.js';
import { SMS_QUEUE_CONCURRENCY as REMINDER_SMS_CONCURRENCY } from '../src/sms/sms.queue.js';

/** Deferred minors from p17/p18 (docs/superpowers/decisions-phase4.md). */
describe('p20 deferred minors', () => {
  let t: TestApp;
  beforeAll(async () => {
    t = await createTestApp();
  });
  afterAll(async () => {
    await t.close();
  });
  beforeEach(async () => {
    vi.restoreAllMocks();
    await t.reset();
  });

  const sms = () => t.app.get<SmsProvider>(SMS_PROVIDER);
  const otp = (mobile: string, purpose: 'login' | 'signup') => t.http().post('/api/v1/auth/otp/request').send({ mobile, purpose });
  const timeout = () => Object.assign(new Error('The operation was aborted due to timeout'), { name: 'TimeoutError' });

  describe('OTP', () => {
    it('a gateway timeout may still have delivered the SMS: the code stays valid and the cooldown holds', async () => {
      vi.spyOn(sms(), 'sendOtp').mockRejectedValueOnce(timeout());
      await otp('09121112233', 'signup').expect(204);
      expect(await t.redis.get('otp:signup:09121112233')).toMatch(/^\d{6}$/);
      expect((await otp('09121112233', 'signup').expect(429)).body.code).toBe('OTP_COOLDOWN');
    });

    it('an unknown login number gets the same cooldown as a known one (no enumeration through 429)', async () => {
      await createUser(t, '09121112244');
      await otp('09121112244', 'login').expect(204);
      await otp('09121112255', 'login').expect(204);
      expect((await otp('09121112244', 'login').expect(429)).body.code).toBe('OTP_COOLDOWN');
      expect((await otp('09121112255', 'login').expect(429)).body.code).toBe('OTP_COOLDOWN');
    });

    it('while the SMS gateway is down, unknown login numbers also answer 502 (no enumeration through 502)', async () => {
      await createUser(t, '09121112266');
      vi.spyOn(sms(), 'sendOtp').mockRejectedValue(new Error('Kavenegar verify/lookup failed: status 502'));
      // Login delivery is asynchronous (p22): the failure is recorded in the background.
      await otp('09121112266', 'login').expect(204);
      await eventually(async () => expect(await t.redis.exists('sms:down')).toBe(1));
      expect((await otp('09121112266', 'login').expect(502)).body.code).toBe('SMS_UNAVAILABLE');
      expect((await otp('09121112277', 'login').expect(502)).body.code).toBe('SMS_UNAVAILABLE');
      // Recovery: a successful send (signup still sends synchronously) clears the outage flag for everyone.
      vi.mocked(sms().sendOtp).mockResolvedValue(undefined);
      await otp('09121112288', 'signup').expect(204);
      await otp('09121112266', 'login').expect(204);
      await otp('09121112277', 'login').expect(204);
    });
  });

  describe('review p21', () => {
    it('repeated gateway timeouts count as an outage: unknown login numbers then answer 502 too', async () => {
      vi.spyOn(sms(), 'sendOtp').mockRejectedValue(timeout());
      for (const m of ['09121113301', '09121113302', '09121113303']) await otp(m, 'signup').expect(204);
      expect((await otp('09121113399', 'login').expect(502)).body.code).toBe('SMS_UNAVAILABLE');
    });

    it('a failing login-day write never blocks sign-in', async () => {
      await createUser(t, '09121113311');
      const days = t.app.get(getModelToken('LoginDay'));
      vi.spyOn(days, 'updateOne').mockRejectedValueOnce(new Error('disk full'));
      await t.http().post('/api/v1/auth/login').send({ mobile: '09121113311', password: 'Pass@1234' }).expect(200);
    });
  });

  it(`reminder SMS go out at most ${REMINDER_SMS_CONCURRENCY} at a time`, async () => {
    const coach = await makeCoach(t, '09121500001', '4218');
    const sara = await makeStudent(t, '09121500011', coach.id);
    const amir = await makeStudent(t, '09121500012', coach.id, 'امیرعلی', 'کاظمی');
    const parent = await makeParent(t, '09121500021');
    await t.mongo.collection('parent_links').insertOne({ parentId: new Types.ObjectId(parent.id), studentId: new Types.ObjectId(sara.id), createdAt: new Date() });
    const classId = (await t.http().post('/api/v1/coach/classes').set(auth(coach.token)).send(classBody({ feeToman: 1_000_000 })).expect(201)).body.id;
    await t.http().post(`/api/v1/coach/classes/${classId}/students`).set(auth(coach.token)).send({ studentIds: [sara.id, amir.id] }).expect(200);
    await t.mongo.collection('training_classes').updateOne({ _id: new Types.ObjectId(classId) }, { $set: { createdAt: new Date(Date.now() - 120 * 86_400_000) } });

    let inFlight = 0;
    let peak = 0;
    let done = 0;
    vi.spyOn(sms(), 'sendText').mockImplementation(async () => {
      peak = Math.max(peak, ++inFlight);
      await new Promise((r) => setTimeout(r, 30));
      inFlight--;
      done++;
    });
    await t.http().post('/api/v1/coach/finance/reminders').set(auth(coach.token)).send({ all: true }).expect(201);
    await eventually(async () => expect(done).toBe(3)); // sara, her parent, amir
    expect(peak).toBeLessThanOrEqual(REMINDER_SMS_CONCURRENCY);
  });

  describe('admin report', () => {
    const report = async (admin: string) => (await t.http().get('/api/v1/admin/reports?from=2026-09-23&to=2026-11-21').set(auth(admin)).expect(200)).body;

    it('paid tuition is read from the same ledger as the coach finance page', async () => {
      const admin = (await adminLogin(t)).token;
      const uid = new Types.ObjectId();
      // Only ledger entries, as the demo seed writes them; the coach finance page counts these.
      await t.mongo.collection('wallet_entries').insertMany([
        { userId: uid, seq: 1, amount: 3_200_000, balanceAfter: 3_200_000, kind: 'tuition_income', description: 'x', idempotencyKey: 'a', createdAt: new Date('2026-10-02T08:00:00Z') },
        { userId: uid, seq: 2, amount: 490_000, balanceAfter: 3_690_000, kind: 'tuition_income', description: 'x', idempotencyKey: 'b', createdAt: new Date('2026-11-02T08:00:00Z') },
        { userId: uid, seq: 3, amount: 50_000, balanceAfter: 3_740_000, kind: 'adjustment', description: 'x', idempotencyKey: 'c', createdAt: new Date('2026-11-02T08:00:00Z') },
      ]);
      expect((await report(admin)).totals.tuition).toEqual({ count: 2, amount: 3_690_000 });
    });

    it('active users counts everyone who signed in during the range, even if they signed in again later', async () => {
      const admin = (await adminLogin(t)).token;
      const u = await createUser(t, '09120000602');
      const id = new Types.ObjectId(u.id);
      await t.mongo.collection('users').updateMany({}, { $set: { lastLoginAt: new Date('2026-12-15T08:00:00Z') } });
      await t.mongo.collection('login_days').deleteMany({});
      // Signed in inside the range and again after it: lastLoginAt alone would miss them.
      await t.mongo.collection('login_days').insertMany([
        { userId: id, day: '2026-11-06' },
        { userId: id, day: '2026-11-07' },
        { userId: id, day: '2026-12-15' },
      ]);
      expect((await report(admin)).totals.activeUsers).toBe(1);
    });

    it('signing in records the day', async () => {
      await adminLogin(t);
      expect(await t.mongo.collection('login_days').countDocuments()).toBe(1);
      await adminLogin(t);
      expect(await t.mongo.collection('login_days').countDocuments()).toBe(1);
    });
  });
});
