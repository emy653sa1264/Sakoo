import { resolve } from 'node:path';
import type Redis from 'ioredis';
import { createRedis } from '../src/redis';
import { RateLimiter } from '../src/redis/rate-limiter';
import { OtpService, type OtpPurpose } from '../src/auth/otp.service';

try {
  process.loadEnvFile(resolve(__dirname, '../../../.env'));
} catch {
  // rely on process environment
}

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
    redis = createRedis(process.env.REDIS_URL ?? 'redis://localhost:6379');
    if (redis.status !== 'ready') await new Promise<void>((r) => redis.once('ready', () => r()));
    limiter = new RateLimiter(redis);
  });
  afterAll(async () => {
    try {
      for (const m of used) {
        const keys = await redis.keys(`*${m}*`);
        if (keys.length) await redis.del(...keys);
      }
    } finally {
      redis.disconnect();
    }
  });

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
    const keys = await redis.keys(`*${m}*`);
    keys.push(...(await redis.keys('rl:otp:ip:198.51.100.77')));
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

  it('10 failed verifies in 24 h lock the mobile (OTP_LOCKED, TTL ~24 h); a success does not reset it', async () => {
    const svc = make();
    const m = mobile();
    for (let i = 0; i < 9; i++) expect(await svc.verify(m, 'login', '123456')).toBe(false);
    await svc.request(m, 'login', {});
    expect(await svc.verify(m, 'login', lastCode(m))).toBe(true); // success: not a failure, not a reset
    expect(await redis.get(`otp:fail:${m}`)).toBe('9');
    expect(await svc.verify(m, 'login', '123456')).toBe(false); // 10th
    const ttl = await redis.ttl(`otp:fail:${m}`);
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
    expect(await redis.get(`otp:fail:${m}`)).toBe('10');
  });
});

describe('OtpService plaintext scan on a throwaway Redis db', () => {
  const TEST_DB = 14;
  let redis: Redis;

  beforeAll(async () => {
    const u = new URL(process.env.REDIS_URL ?? 'redis://localhost:6379');
    u.pathname = `/${TEST_DB}`;
    redis = createRedis(u.toString());
    if (redis.status !== 'ready') await new Promise<void>((r) => redis.once('ready', () => r()));
    expect(redis.options.db).toBe(TEST_DB);
    await redis.flushdb(); // dedicated throwaway Redis db, asserted above
  });
  afterAll(async () => {
    try {
      if (redis.options.db === TEST_DB) await redis.flushdb();
    } finally {
      redis.disconnect();
    }
  });

  it('the code appears in no key NAME and no value (KEYS * across the whole db)', async () => {
    const sent: string[] = [];
    const svc = new OtpService(redis, new RateLimiter(redis), ENV, { send: async (_m, c) => void sent.push(c) });
    const m = '09901234599';
    await svc.request(m, 'login', { ip: '198.51.100.77' });
    await svc.verify(m, 'login', '000000');
    await svc.verify(m, 'login', sent[0]);
    const code = sent[0];
    const token = new RegExp(`(^|[^0-9])${code}([^0-9]|$)`);
    const keys = await redis.keys('*');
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
