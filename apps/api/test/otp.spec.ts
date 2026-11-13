import { Logger } from '@nestjs/common';
import type Redis from 'ioredis';
import { AppError } from '../src/common/errors';
import { RateLimiterUnavailableError, type RateLimiter } from '../src/redis/rate-limiter';
import { OtpService, REQUEST_SCRIPT, VERIFY_SCRIPT, type OtpSender } from '../src/auth/otp.service';

// Emulates the two Lua scripts (same semantics) against an in-memory store driven by the fake clock.
class FakeRedis {
  records = new Map<string, { h: string; a: number; exp: number }>();
  values = new Map<string, string>();
  fail = false;
  async eval(script: string, _n: number, ...args: string[]) {
    if (this.fail) throw new Error('boom redis://secret@host');
    if (script === REQUEST_SCRIPT) {
      const [rec, cd, now, hash, ttl, cooldown] = [args[0], args[1], Number(args[2]), args[3], Number(args[4]), Number(args[5])];
      const until = this.values.get(cd);
      if (until && Number(until) > now) return [0, Math.ceil((Number(until) - now) / 1000)];
      this.records.set(rec, { h: hash, a: 0, exp: now + ttl });
      this.values.set(cd, String(now + cooldown));
      return [1, 0];
    }
    if (script === VERIFY_SCRIPT) {
      const [rec, now, hash, max] = [args[0], Number(args[1]), args[2], Number(args[3])];
      const r = this.records.get(rec);
      if (!r) return [0, 0];
      if (now >= r.exp) {
        this.records.delete(rec);
        return [0, 0];
      }
      const left = Math.ceil((r.exp - now) / 1000);
      if (r.a >= max) return [2, left];
      if (r.h === hash) {
        this.records.delete(rec);
        return [1, 0];
      }
      r.a += 1;
      return [0, 0];
    }
    throw new Error('unknown script');
  }
  async get(k: string) {
    if (this.fail) throw new Error('boom');
    return this.values.get(k) ?? null;
  }
  async del(...keys: string[]) {
    for (const k of keys) {
      this.records.delete(k);
      this.values.delete(k);
    }
    return keys.length;
  }
}

class FakeLimiter {
  counts = new Map<string, number>();
  async hit(key: string, limit: number, _w: number) {
    const n = (this.counts.get(key) ?? 0) + 1;
    this.counts.set(key, n);
    return { allowed: n <= limit, remaining: Math.max(0, limit - n), retryAfterSeconds: n <= limit ? 0 : 3600 };
  }
}

const MOBILE = '09121234567';
const ENV = { JWT_ACCESS_SECRET: 'test-access-secret-not-real' } as never;

function setup() {
  const redis = new FakeRedis();
  const limiter = new FakeLimiter();
  const sent: { mobile: string; code: string; purpose: string }[] = [];
  const sender: OtpSender = { send: async (mobile, code, purpose) => void sent.push({ mobile, code, purpose }) };
  let now = 1_700_000_000_000;
  const svc = new OtpService(redis as unknown as Redis, limiter as unknown as RateLimiter, ENV, sender, { now: () => now });
  return { redis, limiter, sent, svc, advance: (s: number) => (now += s * 1000) };
}

async function expectAppError(p: Promise<unknown>, code: string, status: number) {
  const err = await p.then(() => null, (e: unknown) => e);
  expect(err).toBeInstanceOf(AppError);
  expect(err).toMatchObject({ code, status });
  return err as AppError;
}

describe('OtpService (fakes)', () => {
  it('request returns timings and sends a 6-digit code only through the sender', async () => {
    const { svc, sent, redis } = setup();
    const res = await svc.request(MOBILE, 'login', {});
    expect(res).toEqual({ expiresInSeconds: 120, resendAfterSeconds: 60 });
    expect(sent).toHaveLength(1);
    expect(sent[0].code).toMatch(/^\d{6}$/);
    expect(sent[0]).toMatchObject({ mobile: MOBILE, purpose: 'login' });
    // token match: digits inside the 64-hex HMAC are coincidence, not a leak
    const token = new RegExp(`(^|[^0-9])${sent[0].code}([^0-9]|$)`);
    for (const [k, r] of redis.records) {
      expect(r.h).toMatch(/^[0-9a-f]{64}$/);
      expect(`${k}|${r.a}|${r.exp}`).not.toMatch(token);
    }
    for (const [k, v] of redis.values) expect(`${k}|${v}`).not.toMatch(token);
  });

  it('verify succeeds once; replay is false', async () => {
    const { svc, sent } = setup();
    await svc.request(MOBILE, 'registration', {});
    const code = sent[0].code;
    expect(await svc.verify(MOBILE, 'registration', code)).toBe(true);
    expect(await svc.verify(MOBILE, 'registration', code)).toBe(false);
  });

  it('purposes are isolated; Persian digits in mobile and code are normalised', async () => {
    const { svc, sent } = setup();
    await svc.request('۰۹۱۲۱۲۳۴۵۶۷', 'login', {});
    const code = sent[0].code;
    expect(sent[0].mobile).toBe(MOBILE);
    expect(await svc.verify(MOBILE, 'registration', code)).toBe(false);
    const fa = code.replace(/\d/g, (d) => '۰۱۲۳۴۵۶۷۸۹'[Number(d)]);
    expect(await svc.verify('۰۹۱۲۱۲۳۴۵۶۷', 'login', fa)).toBe(true);
  });

  it('wrong, malformed and never-requested codes are all plain false', async () => {
    const { svc, sent } = setup();
    expect(await svc.verify(MOBILE, 'login', '123456')).toBe(false);
    await svc.request(MOBILE, 'login', {});
    const wrong = sent[0].code === '000000' ? '000001' : '000000';
    expect(await svc.verify(MOBILE, 'login', wrong)).toBe(false);
    expect(await svc.verify(MOBILE, 'login', 'abc')).toBe(false);
    expect(await svc.verify(MOBILE, 'login', '1234567')).toBe(false);
    expect(await svc.verify('not-a-mobile', 'login', '123456')).toBe(false);
  });

  it('5 wrong attempts lock the code: even the right code throws OTP_LOCKED with remaining seconds', async () => {
    const { svc, sent, advance } = setup();
    await svc.request(MOBILE, 'login', {});
    const code = sent[0].code;
    const wrong = code === '000000' ? '000001' : '000000';
    for (let i = 0; i < 5; i++) expect(await svc.verify(MOBILE, 'login', wrong)).toBe(false);
    advance(20);
    const err = await expectAppError(svc.verify(MOBILE, 'login', code), 'OTP_LOCKED', 429);
    expect(err.details).toEqual({ retryAfterSeconds: 100 });
    advance(101);
    expect(await svc.verify(MOBILE, 'login', code)).toBe(false); // expired, same as never requested
  });

  it('request twice within 60 s is OTP_TOO_SOON with retryAfterSeconds; allowed after 60 s', async () => {
    const { svc, advance, sent } = setup();
    await svc.request(MOBILE, 'login', {});
    advance(10);
    const err = await expectAppError(svc.request(MOBILE, 'login', {}), 'OTP_TOO_SOON', 429);
    expect(err.details).toEqual({ retryAfterSeconds: 50 });
    expect(sent).toHaveLength(1);
    advance(50);
    await svc.request(MOBILE, 'login', {});
    expect(sent).toHaveLength(2);
  });

  it('too-soon requests do not consume the daily quota', async () => {
    const { svc, limiter } = setup();
    await svc.request(MOBILE, 'login', {});
    await expectAppError(svc.request(MOBILE, 'login', {}), 'OTP_TOO_SOON', 429);
    expect(limiter.counts.get(`otp:day:${MOBILE}`)).toBe(1);
  });

  it('6th request in a day is OTP_DAILY_LIMIT', async () => {
    const { svc, advance, sent } = setup();
    for (let i = 0; i < 5; i++) {
      await svc.request(MOBILE, 'login', {});
      advance(61);
    }
    expect(sent).toHaveLength(5);
    const err = await expectAppError(svc.request(MOBILE, 'login', {}), 'OTP_DAILY_LIMIT', 429);
    expect(err.details).toMatchObject({ retryAfterSeconds: expect.any(Number) });
    expect(sent).toHaveLength(5);
  });

  it('per-IP limit of 20/hour applies only when ip is given', async () => {
    const { svc, sent } = setup();
    for (let i = 0; i < 20; i++) await svc.request(`0912000${String(i).padStart(4, '0')}`, 'login', { ip: '203.0.113.9' });
    await expectAppError(svc.request('09129999999', 'login', { ip: '203.0.113.9' }), 'OTP_IP_LIMIT', 429);
    await svc.request('09129999999', 'login', { ip: '203.0.113.10' });
    await svc.request('09129999998', 'login', {});
    expect(sent).toHaveLength(22);
  });

  it('invalid mobile is VALIDATION_FAILED and sends nothing', async () => {
    const { svc, sent } = setup();
    await expectAppError(svc.request('12345', 'login', {}), 'VALIDATION_FAILED', 400);
    expect(sent).toHaveLength(0);
  });

  it('code expires after 120 s (fake clock)', async () => {
    const { svc, sent, advance } = setup();
    await svc.request(MOBILE, 'login', {});
    advance(121);
    expect(await svc.verify(MOBILE, 'login', sent[0].code)).toBe(false);
  });

  it('a failing sender discards the code and cooldown and propagates the error', async () => {
    const { redis, limiter } = setup();
    const svc = new OtpService(redis as unknown as Redis, limiter as unknown as RateLimiter, ENV, {
      send: async () => {
        throw new Error('sms down');
      },
    });
    await expect(svc.request(MOBILE, 'login', {})).rejects.toThrow('sms down');
    expect(redis.records.size).toBe(0);
    expect(redis.values.size).toBe(0);
  });

  it('Redis failure fails closed with 503 and the sender is never called', async () => {
    const { svc, redis, sent } = setup();
    const logSpy = jest.spyOn(Logger.prototype, 'error').mockImplementation();
    redis.fail = true;
    await expect(svc.request(MOBILE, 'login', {})).rejects.toBeInstanceOf(RateLimiterUnavailableError);
    await expect(svc.verify(MOBILE, 'login', '123456')).rejects.toBeInstanceOf(RateLimiterUnavailableError);
    expect(sent).toHaveLength(0);
    expect(JSON.stringify(logSpy.mock.calls)).not.toContain('secret');
    logSpy.mockRestore();
  });

  it('never logs the plaintext code', async () => {
    const spies = (['log', 'error', 'warn', 'debug'] as const).map((m) => jest.spyOn(console, m).mockImplementation());
    const { svc, sent } = setup();
    await svc.request(MOBILE, 'login', {});
    await svc.verify(MOBILE, 'login', sent[0].code);
    const logged = JSON.stringify(spies.flatMap((s) => s.mock.calls));
    expect(logged).not.toContain(sent[0].code);
    spies.forEach((s) => s.mockRestore());
  });
});
