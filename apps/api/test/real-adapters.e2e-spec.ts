import { describe, expect, it, vi } from 'vitest';
import { ZibalGateway } from '../src/payments/zibal.gateway.js';
import { KavenegarSmsProvider } from '../src/sms/kavenegar.provider.js';
import { parseEnv } from '../src/config/env.js';

type Call = { url: string; init: RequestInit };
function stubFetch(responses: unknown[]) {
  const calls: Call[] = [];
  const fn = vi.fn(async (url: string | URL, init?: RequestInit) => {
    calls.push({ url: String(url), init: init ?? {} });
    const body = responses.shift();
    if (body instanceof Error) throw body;
    const status = (body as { __status?: number })?.__status ?? 200;
    return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
  });
  return { fn: fn as unknown as typeof fetch, calls };
}
const json = (c: Call) => JSON.parse(String(c.init.body));

describe('ZibalGateway', () => {
  const cfg = { merchant: 'zibal', baseUrl: 'https://gateway.zibal.ir' };

  it('requests in Rial and redirects to the hosted start page', async () => {
    const f = stubFetch([{ result: 100, trackId: 15966442233311, message: 'success' }]);
    const g = new ZibalGateway(cfg, f.fn);
    const r = await g.request({ amount: 150_000, callbackUrl: 'https://seko.ir/cb', description: 'شارژ', orderId: 'o1', mobile: '09120000011' });
    expect(r).toEqual({ trackId: '15966442233311', redirectUrl: 'https://gateway.zibal.ir/start/15966442233311' });
    expect(f.calls[0].url).toBe('https://gateway.zibal.ir/v1/request');
    expect(f.calls[0].init.method).toBe('POST');
    expect(json(f.calls[0])).toMatchObject({ merchant: 'zibal', amount: 1_500_000, callbackUrl: 'https://seko.ir/cb', orderId: 'o1', mobile: '09120000011' });
  });

  it('throws when Zibal refuses the request', async () => {
    const f = stubFetch([{ result: 102, message: 'merchant not found' }]);
    await expect(new ZibalGateway(cfg, f.fn).request({ amount: 1000, callbackUrl: 'x', description: 'd', orderId: 'o' })).rejects.toThrow(/102/);
  });

  it('verify: result 100 is paid, amount converted to Toman', async () => {
    const f = stubFetch([{ result: 100, amount: 1_500_000, refNumber: 9876, status: 1 }]);
    const r = await new ZibalGateway(cfg, f.fn).verify('42');
    expect(r).toEqual({ paid: true, amount: 150_000, refNumber: '9876' });
    expect(f.calls[0].url).toBe('https://gateway.zibal.ir/v1/verify');
    expect(json(f.calls[0])).toEqual({ merchant: 'zibal', trackId: 42 });
  });

  it('verify: already verified (201) falls back to inquiry so a repeat verify still reports paid', async () => {
    const f = stubFetch([{ result: 201, message: 'already verified' }, { result: 100, status: 1, amount: 20_000, refNumber: 55 }]);
    const r = await new ZibalGateway(cfg, f.fn).verify('42');
    expect(r).toEqual({ paid: true, amount: 2_000, refNumber: '55' });
    expect(f.calls[1].url).toBe('https://gateway.zibal.ir/v1/inquiry');
  });

  it('verify: not paid + inquiry still waiting (-1) is not final', async () => {
    const f = stubFetch([{ result: 202, message: 'not paid' }, { result: 100, status: -1 }]);
    expect(await new ZibalGateway(cfg, f.fn).verify('42')).toEqual({ paid: false, amount: 0, final: false });
    expect(f.calls[1].url).toBe('https://gateway.zibal.ir/v1/inquiry');
  });

  it('verify: not paid + inquiry cancelled (3) or card error (5) is final', async () => {
    for (const status of [3, 5, 12]) {
      const f = stubFetch([{ result: 202 }, { result: 100, status }]);
      expect(await new ZibalGateway(cfg, f.fn).verify('42')).toEqual({ paid: false, amount: 0, final: true });
    }
  });

  it('verify: a network or HTTP error throws (the payment stays pending for a retry)', async () => {
    await expect(new ZibalGateway(cfg, stubFetch([new Error('ECONNRESET')]).fn).verify('42')).rejects.toThrow();
    await expect(new ZibalGateway(cfg, stubFetch([{ __status: 502 }]).fn).verify('42')).rejects.toThrow(/502/);
  });
});

describe('KavenegarSmsProvider', () => {
  const cfg = { apiKey: 'SECRETKEY', otpTemplate: 'seko-otp', sender: '10004346', baseUrl: 'https://api.kavenegar.com' };

  it('sends OTP through verify/lookup with the template', async () => {
    const f = stubFetch([{ return: { status: 200, message: 'تایید شد' }, entries: [] }]);
    await new KavenegarSmsProvider(cfg, f.fn).sendOtp('09120000011', '123456');
    expect(f.calls[0].url).toBe('https://api.kavenegar.com/v1/SECRETKEY/verify/lookup.json');
    const body = new URLSearchParams(String(f.calls[0].init.body));
    expect(Object.fromEntries(body)).toEqual({ receptor: '09120000011', token: '123456', template: 'seko-otp' });
  });

  it('sends plain text through sms/send with the sender line', async () => {
    const f = stubFetch([{ return: { status: 200, message: 'ok' }, entries: [] }]);
    await new KavenegarSmsProvider(cfg, f.fn).sendText('09120000011', 'یادآور پرداخت شهریه');
    expect(f.calls[0].url).toBe('https://api.kavenegar.com/v1/SECRETKEY/sms/send.json');
    expect(Object.fromEntries(new URLSearchParams(String(f.calls[0].init.body)))).toEqual({
      receptor: '09120000011',
      message: 'یادآور پرداخت شهریه',
      sender: '10004346',
    });
  });

  it('throws on a Kavenegar error without leaking the API key', async () => {
    const f = stubFetch([{ __status: 401, return: { status: 401, message: 'invalid key' } }]);
    const err = await new KavenegarSmsProvider(cfg, f.fn).sendOtp('09120000011', '1').catch((e: Error) => e);
    expect(err).toBeInstanceOf(Error);
    expect(String((err as Error).message)).toMatch(/401/);
    expect(String((err as Error).message)).not.toContain('SECRETKEY');
  });
});

describe('env: production must use the real adapters', () => {
  const base = {
    NODE_ENV: 'production',
    MONGO_URI: 'mongodb://x/y',
    REDIS_URL: 'redis://x',
    JWT_ACCESS_SECRET: 'a'.repeat(32),
    JWT_REFRESH_SECRET: 'b'.repeat(32),
    SUPER_ADMIN_MOBILE: '09120000000',
    SUPER_ADMIN_PASSWORD: 'a-long-real-password',
  };
  const real = {
    PAYMENT_DRIVER: 'zibal',
    ZIBAL_MERCHANT: 'm',
    SMS_DRIVER: 'kavenegar',
    KAVENEGAR_API_KEY: 'k',
    KAVENEGAR_OTP_TEMPLATE: 't',
  };

  it('defaults to the mocks outside production', () => {
    const e = parseEnv({ ...base, NODE_ENV: 'development' });
    expect(e.PAYMENT_DRIVER).toBe('mock');
    expect(e.SMS_DRIVER).toBe('mock');
  });

  it('rejects mock drivers or missing keys in production', () => {
    expect(() => parseEnv(base)).toThrow(/PAYMENT_DRIVER|SMS_DRIVER/);
    expect(() => parseEnv({ ...base, ...real, ZIBAL_MERCHANT: undefined })).toThrow(/ZIBAL_MERCHANT/);
    expect(() => parseEnv({ ...base, ...real, KAVENEGAR_OTP_TEMPLATE: undefined })).toThrow(/KAVENEGAR_OTP_TEMPLATE/);
  });

  it('rejects the sandbox merchant and a non-https or localhost WEB_ORIGIN in production', () => {
    const origin = { WEB_ORIGIN: 'https://seko.ir' };
    expect(() => parseEnv({ ...base, ...real, ...origin, ZIBAL_MERCHANT: 'zibal' })).toThrow(/ZIBAL_MERCHANT/);
    expect(() => parseEnv({ ...base, ...real })).toThrow(/WEB_ORIGIN/);
    expect(() => parseEnv({ ...base, ...real, WEB_ORIGIN: 'http://seko.ir' })).toThrow(/WEB_ORIGIN/);
  });

  it('treats empty optional values as unset (compose templates)', () => {
    expect(parseEnv({ ...base, NODE_ENV: 'development', KAVENEGAR_SENDER: '', ZIBAL_MERCHANT: '' }).KAVENEGAR_SENDER).toBeUndefined();
  });

  it('rejects the example secrets and the seed admin password in production', () => {
    const ok = { ...base, ...real, WEB_ORIGIN: 'https://seko.ir' };
    expect(() => parseEnv({ ...ok, JWT_ACCESS_SECRET: 'change-me-access-secret-at-least-32-chars' })).toThrow(/JWT_ACCESS_SECRET/);
    expect(() => parseEnv({ ...ok, JWT_REFRESH_SECRET: ok.JWT_ACCESS_SECRET })).toThrow(/JWT_REFRESH_SECRET/);
    expect(() => parseEnv({ ...ok, SUPER_ADMIN_PASSWORD: 'Seko@1234' })).toThrow(/SUPER_ADMIN_PASSWORD/);
    expect(() => parseEnv({ ...ok, SUPER_ADMIN_PASSWORD: 'short-pass1' })).toThrow(/SUPER_ADMIN_PASSWORD/);
    // Development keeps working with the example values.
    expect(parseEnv({ ...ok, NODE_ENV: 'development', SUPER_ADMIN_PASSWORD: 'Seko@1234', JWT_ACCESS_SECRET: 'change-me-access-secret-at-least-32-chars' }).NODE_ENV).toBe('development');
  });

  it('accepts production with real drivers configured', () => {
    expect(parseEnv({ ...base, ...real, WEB_ORIGIN: 'https://seko.ir' }).PAYMENT_DRIVER).toBe('zibal');
  });
});

describe('OTP when the SMS gateway is down', () => {
  it('answers 502 SMS_UNAVAILABLE (not a raw 500) and leaves no usable code behind', async () => {
    const { createTestApp } = await import('./test-app.js');
    const { SMS_PROVIDER } = await import('../src/sms/sms.provider.js');
    const t = await createTestApp();
    try {
      await t.reset();
      vi.spyOn(t.app.get(SMS_PROVIDER), 'sendOtp').mockRejectedValueOnce(new Error('Kavenegar verify/lookup failed: status 502'));
      const res = await t.http().post('/api/v1/auth/otp/request').send({ mobile: '09121112233', purpose: 'signup' });
      expect(res.status).toBe(502);
      expect(res.body.code ?? res.body.error?.code).toBe('SMS_UNAVAILABLE');
      expect(await t.redis.keys('otp:signup:09121112233')).toEqual([]);
      // The cooldown is lifted: an immediate retry reaches the (now healthy) gateway.
      await t.http().post('/api/v1/auth/otp/request').send({ mobile: '09121112233', purpose: 'signup' }).expect(204);
    } finally {
      await t.close();
    }
  });
});
