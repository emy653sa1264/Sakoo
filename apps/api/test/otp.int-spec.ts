import type Redis from 'ioredis';
import { RateLimiter } from '../src/redis/rate-limiter';
import { OtpService, type OtpPurpose } from '../src/auth/otp.service';
import { loadTestEnv } from './helpers/env';
import { TEST_DBS, connectTestRedis, dropTestRedis, scanKeys } from './helpers/redis';

loadTestEnv();

const ENV = { JWT_ACCESS_SECRET: 'int-test-access-secret-not-real' } as never;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

describe('OtpService (real Redis)', () => {
  let redis: Redis;
  let limiter: RateLimiter;
  const sent: { mobile: string; code: string; purpose: OtpPurpose }[] = [];
  const sender = { send: async (mobile: string, code: string, purpose: OtpPurpose) => void sent.push({ mobile, code, purpose }) };
  const used = new Set<string>();
  // unique throwaway mobiles per test
  let seq = Math.floor(Math.random() * 9_000_000) + 1_000_000;
  const mobile = () => {
    const m = `0990${seq++}`;
    used.add(m);
    return m;
  };
  const lastCode = (m: string) => sent.filter((s) => s.mobile === m).at(-1)!.code;
  const make = (opts = {}) => new OtpService(redis, limiter, ENV, sender, opts);

  beforeAll(async () => {
    redis = await connectTestRedis(TEST_DBS.otp);
    limiter = new RateLimiter(redis);
  });
  // requests without an ip share the 20/hour 'unknown' bucket; every test starts with it empty
  beforeEach(async () => void (await redis.del('rl:otp:ip:unknown', 'rl:otp:vip:unknown')));
  afterAll(async () => dropTestRedis(redis));

  it('request then verify succeeds once; record has a real TTL', async () => {
    const svc = make();
    const m = mobile();
    await svc.request(m, 'login', {});
    const ttl = await redis.pttl(`otp:rec:login:${m}`);
    expect(ttl).toBeGreaterThan(100_000);
    expect(ttl).toBeLessThanOrEqual(120_000);
    expect(await svc.verify(m, 'login', lastCode(m))).toBe(true);
    expect(await svc.verify(m, 'login', lastCode(m))).toBe(false);
    expect(await redis.exists(`otp:rec:login:${m}`)).toBe(0);
  });

  it('10 parallel verifies with the right code yield exactly one true', async () => {
    const svc = make();
    const m = mobile();
    await svc.request(m, 'registration', {});
    const code = lastCode(m);
    const results = await Promise.all(Array.from({ length: 10 }, () => svc.verify(m, 'registration', code)));
    expect(results.filter(Boolean)).toHaveLength(1);
  });

  it('5 wrong attempts lock the code; the right code then gets OTP_LOCKED', async () => {
    const svc = make();
    const m = mobile();
    await svc.request(m, 'login', {});
    const code = lastCode(m);
    const wrong = code === '000000' ? '000001' : '000000';
    for (let i = 0; i < 5; i++) expect(await svc.verify(m, 'login', wrong)).toBe(false);
    await expect(svc.verify(m, 'login', code)).rejects.toMatchObject({ code: 'OTP_LOCKED', status: 429 });
  });

  it('parallel wrong attempts never allow more than 5 tries', async () => {
    const svc = make();
    const m = mobile();
    await svc.request(m, 'login', {});
    const code = lastCode(m);
    const wrong = code === '000000' ? '000001' : '000000';
    const results = await Promise.allSettled(Array.from({ length: 12 }, () => svc.verify(m, 'login', wrong)));
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(5);
    expect(results.filter((r) => r.status === 'rejected')).toHaveLength(7);
  });

  it('code expires (1 s TTL) and the record is gone from Redis', async () => {
    const svc = make({ ttlSeconds: 1 });
    const m = mobile();
    await svc.request(m, 'login', {});
    const code = lastCode(m);
    await sleep(1300);
    expect(await svc.verify(m, 'login', code)).toBe(false);
    expect(await redis.exists(`otp:rec:login:${m}`)).toBe(0);
  });

  it('resend cooldown and 5/day limit hold against real Redis', async () => {
    const svc = make({ cooldownSeconds: 1 });
    const m = mobile();
    await svc.request(m, 'login', {});
    await expect(svc.request(m, 'login', {})).rejects.toMatchObject({ code: 'OTP_TOO_SOON', status: 429 });
    for (let i = 0; i < 4; i++) {
      await sleep(1100);
      await svc.request(m, 'login', {});
    }
    await sleep(1100);
    await expect(svc.request(m, 'login', {})).rejects.toMatchObject({ code: 'OTP_DAILY_LIMIT', status: 429 });
  }, 20_000);

  it('concurrent requests for one mobile: exactly one passes the cooldown', async () => {
    const svc = make();
    const m = mobile();
    const results = await Promise.allSettled(Array.from({ length: 8 }, () => svc.request(m, 'login', {})));
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    expect(sent.filter((s) => s.mobile === m)).toHaveLength(1);
  });

  it('the plaintext code never appears in any Redis key or value', async () => {
    const svc = make();
    const m = mobile();
    await svc.request(m, 'login', { ip: '198.51.100.77' });
    const code = lastCode(m);
    const keys = await scanKeys(redis, `*${m}*`);
    keys.push(...(await scanKeys(redis, 'rl:otp:ip:198.51.100.77')));
    expect(keys.length).toBeGreaterThanOrEqual(3);
    // Token match (not substring): digits inside the 64-hex HMAC, the mobile or a timestamp are coincidence, not a leak.
    const token = new RegExp(`(^|[^0-9])${code}([^0-9]|$)`);
    for (const key of keys) {
      const type = await redis.type(key);
      const fields = type === 'hash' ? await redis.hgetall(key) : { v: type === 'string' ? ((await redis.get(key)) ?? '') : '' };
      for (const [f, v] of Object.entries(fields)) {
        if (f === 'h') {
          expect(v).toMatch(/^[0-9a-f]{64}$/); // HMAC-SHA256 hex, not the code
          continue;
        }
        expect(`${key}|${f}|${v}`).not.toMatch(token);
      }
    }
    await redis.del('rl:otp:ip:198.51.100.77');
  });

  it('10 failed verifies in 24 h lock that (ip, mobile) pair (OTP_LOCKED, TTL ~24 h); a success does not reset it', async () => {
    const svc = make();
    const m = mobile();
    for (let i = 0; i < 9; i++) expect(await svc.verify(m, 'login', '123456')).toBe(false);
    await svc.request(m, 'login', {});
    expect(await svc.verify(m, 'login', lastCode(m))).toBe(true); // success: not a failure, not a reset
    expect(await redis.get(`otp:fail:unknown:${m}`)).toBe('9');
    expect(await svc.verify(m, 'login', '123456')).toBe(false); // 10th
    const ttl = await redis.ttl(`otp:fail:unknown:${m}`);
    expect(ttl).toBeGreaterThan(86_000);
    expect(ttl).toBeLessThanOrEqual(86_400);
    await expect(svc.verify(m, 'login', '123456')).rejects.toMatchObject({ code: 'OTP_LOCKED', status: 429 });
    await expect(svc.verify(m, 'registration', '654321')).rejects.toMatchObject({ code: 'OTP_LOCKED', status: 429 });
  });

  it('parallel failed verifies cannot exceed the 10-failure budget', async () => {
    const svc = make();
    const m = mobile();
    const results = await Promise.allSettled(Array.from({ length: 25 }, () => svc.verify(m, 'login', '123456')));
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(10);
    expect(await redis.get(`otp:fail:unknown:${m}`)).toBe('10');
  });
  it('verify per-IP limit: the 61st verify from one IP in an hour is OTP_IP_LIMIT, even for the right code', async () => {
    const svc = make();
    const m = mobile();
    await svc.request(m, 'login', { ip: '203.0.113.9' });
    const code = lastCode(m);
    for (let i = 0; i < 60; i++) {
      await svc.verify(`0991${String(1000000 + i)}`, 'login', '123456', { ip: '203.0.113.9' }); // 60 different mobiles
    }
    await expect(svc.verify(m, 'login', code, { ip: '203.0.113.9' })).rejects.toMatchObject({ code: 'OTP_IP_LIMIT', status: 429, details: { retryAfterSeconds: expect.any(Number) } });
    expect(await svc.verify(m, 'login', code, { ip: '203.0.113.10' })).toBe(true); // another IP is unaffected
    expect(await redis.ttl('rl:otp:vip:203.0.113.9')).toBeGreaterThan(3500);
  });

  it('an attacker IP that exhausts ITS budget is locked alone: a different IP still verifies the right code; request() is never blocked', async () => {
    const svc = make();
    const m = mobile();
    const attacker = { ip: '198.51.100.50' };
    // the attacker guesses before the owner has asked for anything (no record: every guess is a counted failure)
    for (let i = 0; i < 10; i++) expect(await svc.verify(m, 'login', '123456', attacker)).toBe(false);
    await expect(svc.verify(m, 'login', '123456', attacker)).rejects.toMatchObject({ code: 'OTP_LOCKED', status: 429 });
    expect(await redis.get(`otp:fail:198.51.100.50:${m}`)).toBe('10');
    expect(await redis.exists(`otp:fail:unknown:${m}`)).toBe(0); // no global per-mobile counter exists
    // request() is not blocked by any failure budget, and the attacker's lock does not touch the owner
    await expect(svc.request(m, 'login', { ip: '192.0.2.1' })).resolves.toMatchObject({ expiresInSeconds: 120 });
    const code = lastCode(m);
    await expect(svc.verify(m, 'login', code, attacker)).rejects.toMatchObject({ code: 'OTP_LOCKED' }); // even the right code, from the locked address
    expect(await svc.verify(m, 'login', code, { ip: '192.0.2.1' })).toBe(true);
  });

  it('global guess bound per mobile stays 25/day: 5 codes x 5 attempts, spread over many IPs', async () => {
    const svc = make();
    const m = mobile();
    let wrongAttempts = 0;
    for (let c = 0; c < 5; c++) {
      await redis.del(`otp:cd:login:${m}`);
      await svc.request(m, 'login', { ip: `192.0.2.${c + 10}` });
      const wrong = lastCode(m) === '000000' ? '000001' : '000000';
      for (let a = 0; a < 5; a++) {
        expect(await svc.verify(m, 'login', wrong, { ip: `203.0.113.${c * 10 + a}` })).toBe(false);
        wrongAttempts++;
      }
      await expect(svc.verify(m, 'login', wrong, { ip: `203.0.114.${c}` })).rejects.toMatchObject({ code: 'OTP_LOCKED' }); // code locked
    }
    expect(wrongAttempts).toBe(25);
    await redis.del(`otp:cd:login:${m}`);
    await expect(svc.request(m, 'login', { ip: '192.0.2.99' })).rejects.toMatchObject({ code: 'OTP_DAILY_LIMIT' });
  });

  it('verify mints no key from malformed mobiles; fail keys are bounded by valid mobile x ip bucket', async () => {
    const svc = make();
    const before = (await scanKeys(redis, 'otp:fail:*')).length;
    for (const bad of ['x'.repeat(30), '0912', '09abc', '../etc', '09123456789012345']) {
      expect(await svc.verify(bad, 'login', '123456', { ip: 'not an ip %$' })).toBe(false);
    }
    expect((await scanKeys(redis, 'otp:fail:*')).length).toBe(before);
    const m = mobile();
    await svc.verify(m, 'login', '123456', { ip: '2001:db8:1:2:3:4:5:6' });
    await svc.verify(m, 'login', '123456', { ip: '2001:db8:1:2:ffff::1' }); // same /64: same key
    await svc.verify(m, 'login', '123456', { ip: 'garbage' });
    expect((await scanKeys(redis, `otp:fail:*:${m}`)).sort()).toEqual([`otp:fail:unknown:${m}`, `otp:fail:v6:2001:db8:1:2:${m}`].sort());
  });

  it('deliver:false stores a code nobody knows, sends nothing, and still applies the cooldown and daily limit', async () => {
    const svc = make();
    const m = mobile();
    const before = sent.length;
    await expect(svc.request(m, 'login', { ip: '192.0.2.7', deliver: false })).resolves.toEqual({ expiresInSeconds: 120, resendAfterSeconds: 60 });
    expect(sent.length).toBe(before);
    expect(await redis.exists(`otp:rec:login:${m}`)).toBe(1);
    expect(await redis.pttl(`otp:cd:login:${m}`)).toBeGreaterThan(0);
    await expect(svc.request(m, 'login', { ip: '192.0.2.7', deliver: false })).rejects.toMatchObject({ code: 'OTP_TOO_SOON' });
    await expect(svc.request(m, 'login', { ip: '192.0.2.7' })).rejects.toMatchObject({ code: 'OTP_TOO_SOON' }); // a real request is also blocked
    expect(await svc.verify(m, 'login', '000000', { ip: '192.0.2.8' })).toBe(false);
  });
});

describe('OtpService plaintext scan on a throwaway Redis db', () => {
  let redis: Redis;

  beforeAll(async () => {
    redis = await connectTestRedis(TEST_DBS.otpScan);
  });
  afterAll(async () => dropTestRedis(redis));

  it('the code appears in no key NAME and no value (SCAN of every key in the db)', async () => {
    const sent: string[] = [];
    const svc = new OtpService(redis, new RateLimiter(redis), ENV, { send: async (_m, c) => void sent.push(c) });
    const m = '09901234599';
    await svc.request(m, 'login', { ip: '198.51.100.77' });
    await svc.verify(m, 'login', '000000');
    await svc.verify(m, 'login', sent[0]);
    const code = sent[0];
    const token = new RegExp(`(^|[^0-9])${code}([^0-9]|$)`);
    const keys = await scanKeys(redis, '*');
    expect(keys.length).toBeGreaterThanOrEqual(4);
    for (const key of keys) {
      expect(key).not.toMatch(token);
      const type = await redis.type(key);
      const fields = type === 'hash' ? await redis.hgetall(key) : { v: type === 'string' ? ((await redis.get(key)) ?? '') : '' };
      for (const [f, v] of Object.entries(fields)) {
        if (f === 'h') {
          expect(v).toMatch(/^[0-9a-f]{64}$/);
          continue;
        }
        expect(`${key}|${f}|${v}`).not.toMatch(token);
      }
    }
  });
});
