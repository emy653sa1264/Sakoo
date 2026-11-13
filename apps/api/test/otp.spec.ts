import { createHmac } from 'node:crypto';
import { Logger } from '@nestjs/common';
import type Redis from 'ioredis';
import { AppError } from '../src/common/errors';
import { RateLimiterUnavailableError, type RateLimiter } from '../src/redis/rate-limiter';
import { OtpService, REQUEST_SCRIPT, VERIFY_SCRIPT, type OtpSender } from '../src/auth/otp.service';

// Emulates the two Lua scripts (same semantics) against an in-memory store driven by the fake clock.
class FakeRedis {
  records = new Map<string, { h: string; a: number; exp: number }>();
  values = new Map<string, string>();
  fails = new Map<string, { n: number; exp: number }>();
  /** every argument ever passed to eval/get/del, for the no-plaintext-code assertion */
  seen: string[] = [];
  fail = false;
  async eval(script: string, _n: number, ...args: string[]) {
    this.seen.push(...args.map(String));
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
      const [rec, failKey, now, hash, max, failLimit, failWindow] = [
        args[0], args[1], Number(args[2]), args[3], Number(args[4]), Number(args[5]), Number(args[6]),
      ];
      let f = this.fails.get(failKey);
      if (f && now >= f.exp) f = undefined;
      if (f && f.n >= failLimit) return [3, Math.ceil((f.exp - now) / 1000)];
      const bad = (): [number, number] => {
        const cur = f ?? { n: 0, exp: now + failWindow * 1000 };
        cur.n += 1;
        this.fails.set(failKey, cur);
        return [0, 0];
      };
      const r = this.records.get(rec);
      if (!r) return bad();
      if (now >= r.exp) {
        this.records.delete(rec);
        return bad();
      }
      const left = Math.ceil((r.exp - now) / 1000);
      if (r.a >= max) return [2, left];
      if (r.h === hash) {
        this.records.delete(rec);
        return [1, 0];
      }
      r.a += 1;
      return bad();
    }
    throw new Error('unknown script');
  }
  async get(k: string) {
    this.seen.push(k);
    if (this.fail) throw new Error('boom');
    return this.values.get(k) ?? null;
  }
  async del(...keys: string[]) {
    this.seen.push(...keys);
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
const SECRET = 'test-access-secret-not-real';
const ENV = { JWT_ACCESS_SECRET: SECRET } as never;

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

  it('stores exactly HMAC(HMAC(JWT_ACCESS_SECRET,"sakko-otp-v1"), "purpose:mobile:code"); no redis argument carries the code', async () => {
    const { svc, sent, redis } = setup();
    await svc.request(MOBILE, 'login', {});
    const code = sent[0].code;
    const key = createHmac('sha256', SECRET).update('sakko-otp-v1').digest();
    const expected = createHmac('sha256', key).update(`login:${MOBILE}:${code}`).digest('hex');
    expect(redis.records.get(`otp:rec:login:${MOBILE}`)!.h).toBe(expected);
    await svc.verify(MOBILE, 'login', '000000');
    await svc.verify(MOBILE, 'login', code);
    const token = new RegExp(`(^|[^0-9])${code}([^0-9]|$)`);
    expect(redis.seen.length).toBeGreaterThan(5);
    for (const a of redis.seen) {
      if (/^[0-9a-f]{64}$/.test(a)) continue; // HMAC digests: digit runs inside hex are coincidence
      expect(a).not.toBe(code);
      expect(a).not.toMatch(token);
    }
    expect(redis.seen).toContain(expected);
  });

  it('rejects a purpose that is not exactly login|registration (request and verify)', async () => {
    const { svc, sent, redis } = setup();
    for (const bad of ['admin', 'LOGIN', 'login ', '', undefined, null, 5, '__proto__', {}]) {
      await expectAppError(svc.request(MOBILE, bad as never, {}), 'VALIDATION_FAILED', 400);
      await expectAppError(svc.verify(MOBILE, bad as never, '123456'), 'VALIDATION_FAILED', 400);
    }
    expect(sent).toHaveLength(0);
    expect(redis.seen).toHaveLength(0);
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

  it('per-IP limit of 20/hour; distinct IPs are independent', async () => {
    const { svc, sent } = setup();
    for (let i = 0; i < 20; i++) await svc.request(`0912000${String(i).padStart(4, '0')}`, 'login', { ip: '203.0.113.9' });
    await expectAppError(svc.request('09129999999', 'login', { ip: '203.0.113.9' }), 'OTP_IP_LIMIT', 429);
    await svc.request('09129999999', 'login', { ip: '203.0.113.10' });
    expect(sent).toHaveLength(21);
  });

  it('IPv4-mapped IPv6 shares the IPv4 bucket', async () => {
    const { svc, limiter } = setup();
    await svc.request('09121110001', 'login', { ip: '::ffff:203.0.113.9' });
    await svc.request('09121110002', 'login', { ip: '203.0.113.9' });
    await svc.request('09121110003', 'login', { ip: '::FFFF:cb00:7109' }); // hex form of 203.0.113.9
    expect([...limiter.counts.keys()].filter((k) => k.startsWith('otp:ip:'))).toEqual(['otp:ip:203.0.113.9']);
    expect(limiter.counts.get('otp:ip:203.0.113.9')).toBe(3);
  });

  it('IPv6 is bucketed by /64 (any spelling); different /64s are separate', async () => {
    const { svc, limiter } = setup();
    await svc.request('09121110001', 'login', { ip: '2001:db8:1:2:aaaa::1' });
    await svc.request('09121110002', 'login', { ip: '2001:DB8:1:2:0:0:0:ffff' });
    await svc.request('09121110003', 'login', { ip: '2001:db8:1:3::1' });
    await svc.request('09121110004', 'login', { ip: 'fe80::1%eth0' });
    const keys = [...limiter.counts.keys()].filter((k) => k.startsWith('otp:ip:')).sort();
    expect(keys).toEqual(['otp:ip:v6:2001:db8:1:2', 'otp:ip:v6:2001:db8:1:3', 'otp:ip:v6:fe80:0:0:0']);
    expect(limiter.counts.get('otp:ip:v6:2001:db8:1:2')).toBe(2);
  });

  it('a whole /64 shares one 20/hour quota', async () => {
    const { svc } = setup();
    for (let i = 0; i < 20; i++) await svc.request(`0912000${String(i).padStart(4, '0')}`, 'login', { ip: `2001:db8:5:5:${i}::1` });
    await expectAppError(svc.request('09129999999', 'login', { ip: '2001:db8:5:5:ffff::1' }), 'OTP_IP_LIMIT', 429);
  });

  it('missing, empty or garbage ip falls into one shared "unknown" bucket with the same limit (never skipped)', async () => {
    const { svc, limiter } = setup();
    const ips: (string | undefined)[] = [undefined, '', '   ', 'not-an-ip'];
    for (let i = 0; i < 20; i++) await svc.request(`0912000${String(i).padStart(4, '0')}`, 'login', i % 2 ? {} : { ip: ips[i % ips.length] });
    expect(limiter.counts.get('otp:ip:unknown')).toBe(20);
    await expectAppError(svc.request('09129999999', 'login', {}), 'OTP_IP_LIMIT', 429);
    await expectAppError(svc.request('09129999998', 'login', { ip: '' }), 'OTP_IP_LIMIT', 429);
  });

  it('a too-soon retry does not burn per-IP quota (cooldown is peeked before the IP is charged)', async () => {
    const { svc, limiter } = setup();
    await svc.request(MOBILE, 'login', { ip: '203.0.113.9' });
    for (let i = 0; i < 3; i++) await expectAppError(svc.request(MOBILE, 'login', { ip: '203.0.113.9' }), 'OTP_TOO_SOON', 429);
    expect(limiter.counts.get('otp:ip:203.0.113.9')).toBe(1);
  });

  it('10 failed verifies per mobile per 24 h, then OTP_LOCKED even for the right code', async () => {
    const { svc, sent, advance } = setup();
    // 5 wrong against code #1, then a fresh code and 5 more, so the per-code lock never masks the cumulative counter
    await svc.request(MOBILE, 'login', {});
    const wrong1 = sent[0].code === '000000' ? '000001' : '000000';
    for (let i = 0; i < 5; i++) expect(await svc.verify(MOBILE, 'login', wrong1)).toBe(false);
    advance(61);
    await svc.request(MOBILE, 'login', {});
    const fresh = sent[1].code;
    const wrong2 = fresh === '000000' ? '000001' : '000000';
    for (let i = 0; i < 5; i++) expect(await svc.verify(MOBILE, 'login', wrong2)).toBe(false);
    const err = await expectAppError(svc.verify(MOBILE, 'login', fresh), 'OTP_LOCKED', 429);
    // the cumulative 24 h lock, not the 2-minute per-code lock
    expect((err.details as { retryAfterSeconds: number }).retryAfterSeconds).toBeGreaterThan(80_000);
    advance(24 * 3600 - 80);
    await expectAppError(svc.verify(MOBILE, 'login', fresh), 'OTP_LOCKED', 429);
    advance(30);
    expect(await svc.verify(MOBILE, 'login', fresh)).toBe(false); // window over (the code itself expired long ago)
  });

  it('successful verifies do not reset the failure budget', async () => {
    const { svc, sent, advance } = setup();
    for (let i = 0; i < 9; i++) expect(await svc.verify(MOBILE, 'login', '123456')).toBe(false);
    await svc.request(MOBILE, 'login', {});
    expect(await svc.verify(MOBILE, 'login', sent[0].code)).toBe(true);
    advance(61);
    await svc.request(MOBILE, 'login', {});
    expect(await svc.verify(MOBILE, 'login', sent[1].code === '000000' ? '000001' : '000000')).toBe(false); // 10th failure
    await expectAppError(svc.verify(MOBILE, 'login', sent[1].code), 'OTP_LOCKED', 429);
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

describe('OtpService deliver:false and verify IP budget (fakes)', () => {
  it('deliver:false never calls the sender but stores a record and starts the cooldown, identical result shape', async () => {
    const { svc, sent, redis } = setup();
    const res = await svc.request(MOBILE, 'login', { ip: '203.0.113.5', deliver: false });
    expect(res).toEqual({ expiresInSeconds: 120, resendAfterSeconds: 60 });
    expect(sent).toHaveLength(0);
    expect(redis.records.has(`otp:rec:login:${MOBILE}`)).toBe(true);
    expect(redis.values.has(`otp:cd:login:${MOBILE}`)).toBe(true);
    await expectAppError(svc.request(MOBILE, 'login', { ip: '203.0.113.5', deliver: false }), 'OTP_TOO_SOON', 429);
  });

  it('deliver:false charges the same IP and daily limiters as a real request', async () => {
    const { svc, limiter } = setup();
    await svc.request(MOBILE, 'login', { ip: '203.0.113.5', deliver: false });
    expect(limiter.counts.get('otp:ip:203.0.113.5')).toBe(1);
    expect(limiter.counts.get(`otp:day:${MOBILE}`)).toBe(1);
  });

  it('verify charges otp:vip:{ip bucket} (60/h) before touching the code, and refuses over the limit', async () => {
    const { svc, limiter, redis } = setup();
    for (let i = 0; i < 60; i++) await svc.verify(`0991${1000000 + i}`, 'login', '123456', { ip: '::ffff:203.0.113.5' });
    expect(limiter.counts.get('otp:vip:203.0.113.5')).toBe(60);
    const seenBefore = redis.seen.length;
    await expectAppError(svc.verify(MOBILE, 'login', '123456', { ip: '203.0.113.5' }), 'OTP_IP_LIMIT', 429);
    expect(redis.seen.length).toBe(seenBefore); // the script never ran: no failure budget was spent
  });

  it('verify without an ip uses the shared unknown bucket (never unlimited)', async () => {
    const { svc, limiter } = setup();
    await svc.verify(MOBILE, 'login', '123456');
    expect(limiter.counts.get('otp:vip:unknown')).toBe(1);
  });
});
