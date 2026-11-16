import { createTestApp, TestApp } from './test-app.js';
import { createUser } from './helpers.js';
import { eventually } from './training-helpers.js';
import { SMS_PROVIDER, SmsProvider, SmsRecipientError } from '../src/sms/sms.provider.js';
import { KavenegarSmsProvider } from '../src/sms/kavenegar.provider.js';

/** Security review of p22: no enumeration through a background failure, no global lockout from one bad number. */
describe('p22b OTP outage handling', () => {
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
  const gatewayDown = () => new Error('Kavenegar verify/lookup failed: status 502');

  it('after a background login failure, known and unknown numbers both keep the cooldown (same answer on retry)', async () => {
    await createUser(t, '09121115501');
    let failed = false;
    vi.spyOn(sms(), 'sendOtp').mockImplementation(async () => {
      failed = true;
      throw gatewayDown();
    });
    await otp('09121115501', 'login').expect(204);
    await otp('09121115599', 'login').expect(204);
    await eventually(async () => expect(failed).toBe(true));
    await new Promise((r) => setTimeout(r, 50)); // let the background failure finish
    expect((await otp('09121115501', 'login').expect(429)).body.code).toBe('OTP_COOLDOWN');
    expect((await otp('09121115599', 'login').expect(429)).body.code).toBe('OTP_COOLDOWN');
  });

  it('a failure caused by one number (invalid receptor) never flags a global outage', async () => {
    vi.spyOn(sms(), 'sendOtp').mockRejectedValue(new SmsRecipientError('Kavenegar verify/lookup failed: status 411'));
    for (const m of ['09121115511', '09121115512', '09121115513']) {
      const r = await otp(m, 'signup').expect(422);
      expect(r.body.code).toBe('SMS_RECIPIENT_REJECTED');
    }
    expect(await t.redis.exists('sms:down')).toBe(0);
  });

  it('one gateway failure is not an outage; failures for two different numbers are', async () => {
    vi.spyOn(sms(), 'sendOtp').mockRejectedValue(gatewayDown());
    await otp('09121115521', 'signup').expect(502);
    await otp('09121115521', 'signup').expect(502); // same number again: still one number
    expect(await t.redis.exists('sms:down')).toBe(0);
    await otp('09121115522', 'signup').expect(502);
    expect(await t.redis.exists('sms:down')).toBe(1);
    expect((await otp('09121115599', 'login').expect(502)).body.code).toBe('SMS_UNAVAILABLE');
  });

  it('Kavenegar status 411 (invalid receptor) is reported as a recipient error', async () => {
    const fetchImpl = (async () => new Response(JSON.stringify({ return: { status: 411, message: 'receptor invalid' } }), { status: 400 })) as typeof fetch;
    const p = new KavenegarSmsProvider({ apiKey: 'k', otpTemplate: 't', baseUrl: 'https://api.kavenegar.test' }, fetchImpl);
    await expect(p.sendOtp('09121115531', '123456')).rejects.toBeInstanceOf(SmsRecipientError);
  });
});
