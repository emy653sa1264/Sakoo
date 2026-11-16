import { createTestApp, TestApp } from './test-app.js';
import { createUser } from './helpers.js';
import { eventually } from './training-helpers.js';
import { SMS_PROVIDER, SmsProvider } from '../src/sms/sms.provider.js';
import { SmsQueue, SMS_QUEUE_CONCURRENCY } from '../src/sms/sms.queue.js';

/** The last two deferred minors (p21 review). */
describe('p22 deferred minors', () => {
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

  describe('login OTP timing does not reveal accounts', () => {
    it('a known number answers without waiting for the SMS gateway', async () => {
      await createUser(t, '09121114401');
      let sent = false;
      vi.spyOn(sms(), 'sendOtp').mockImplementation(async () => {
        await new Promise((r) => setTimeout(r, 600));
        sent = true;
      });
      const started = Date.now();
      await otp('09121114401', 'login').expect(204);
      expect(Date.now() - started).toBeLessThan(300);
      await eventually(async () => expect(sent).toBe(true));
    });

    it('a background delivery failure drops the code but keeps the cooldown (a retry answers like an unknown number)', async () => {
      await createUser(t, '09121114402');
      let failed = false;
      vi.spyOn(sms(), 'sendOtp').mockImplementation(async () => {
        failed = true;
        throw new Error('Kavenegar verify/lookup failed: status 502');
      });
      await otp('09121114402', 'login').expect(204);
      await eventually(async () => expect(failed).toBe(true));
      await eventually(async () => expect(await t.redis.exists('otp:login:09121114402')).toBe(0));
      expect(await t.redis.exists('otp:cd:09121114402')).toBe(1);
      expect(await t.redis.exists('sms:down')).toBe(0); // one number is not an outage (p22b)
      expect((await otp('09121114402', 'login').expect(429)).body.code).toBe('OTP_COOLDOWN');
    });
  });

  describe('SMS queue', () => {
    it(`is shared by every caller: at most ${SMS_QUEUE_CONCURRENCY} in flight however many batches arrive`, async () => {
      let inFlight = 0;
      let peak = 0;
      const got: string[] = [];
      vi.spyOn(sms(), 'sendText').mockImplementation(async (mobile) => {
        peak = Math.max(peak, ++inFlight);
        await new Promise((r) => setTimeout(r, 30));
        inFlight--;
        got.push(mobile);
      });
      const q = t.app.get(SmsQueue);
      const batch = (p: string) => [1, 2, 3].map((i) => ({ mobile: `0912111${p}00${i}`, text: 'x' }));
      await Promise.all([q.enqueue(batch('55')), q.enqueue(batch('66'))]);
      await eventually(async () => expect(got).toHaveLength(6));
      expect(peak).toBeLessThanOrEqual(SMS_QUEUE_CONCURRENCY);
      expect(await t.redis.llen('sms:queue')).toBe(0);
      expect(await t.redis.llen('sms:queue:processing')).toBe(0);
    });

    it('messages left in flight by a restart are sent when the API starts again', async () => {
      const got: string[] = [];
      vi.spyOn(sms(), 'sendText').mockImplementation(async (mobile) => {
        got.push(mobile);
      });
      // What a crash mid-send leaves behind: one job taken but not finished, one still waiting.
      await t.redis.rpush('sms:queue:processing', JSON.stringify({ mobile: '09121117701', text: 'x' }));
      await t.redis.rpush('sms:queue', JSON.stringify({ mobile: '09121117702', text: 'x' }));
      await t.app.get(SmsQueue).onApplicationBootstrap();
      await eventually(async () => expect(got.sort()).toEqual(['09121117701', '09121117702']));
      expect(await t.redis.llen('sms:queue:processing')).toBe(0);
    });
  });
});
