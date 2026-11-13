import type Redis from 'ioredis';
import { RateLimiter } from '../src/redis/rate-limiter';
import { loadTestEnv } from './helpers/env';
import { TEST_DBS, connectTestRedis, dropTestRedis } from './helpers/redis';

loadTestEnv();

describe('RateLimiter (real Redis)', () => {
  let redis: Redis;
  let rl: RateLimiter;
  const prefix = `itest:rl:${process.pid}:${Date.now()}:`;

  beforeAll(async () => {
    redis = await connectTestRedis(TEST_DBS.rateLimiter);
    rl = new RateLimiter(redis);
  });
  afterAll(async () => dropTestRedis(redis));

  it('allows 5 hits then denies the 6th; keys are independent', async () => {
    for (let i = 0; i < 5; i++) expect((await rl.hit(`${prefix}a`, 5, 60)).allowed).toBe(true);
    const denied = await rl.hit(`${prefix}a`, 5, 60);
    expect(denied).toMatchObject({ allowed: false, remaining: 0 });
    expect(denied.retryAfterSeconds).toBeGreaterThan(0);
    expect((await rl.hit(`${prefix}b`, 5, 60)).allowed).toBe(true);
  });

  it('allows again after the window expires', async () => {
    const key = `${prefix}expiry`;
    expect((await rl.hit(key, 1, 1)).allowed).toBe(true);
    expect((await rl.hit(key, 1, 1)).allowed).toBe(false);
    await new Promise((r) => setTimeout(r, 1200));
    expect((await rl.hit(key, 1, 1)).allowed).toBe(true);
  });

  it('concurrent 20 hits with limit 10 allow exactly 10', async () => {
    const key = `${prefix}conc`;
    const results = await Promise.all(Array.from({ length: 20 }, () => rl.hit(key, 10, 60)));
    expect(results.filter((r) => r.allowed)).toHaveLength(10);
  });

  it('denied hits do not refresh the TTL and retryAfterSeconds decreases', async () => {
    const key = `${prefix}ttl`;
    const sleep = (ms: number) => new Promise((res) => setTimeout(res, ms));
    await rl.hit(key, 1, 5);
    await sleep(1500);
    const before = await redis.ttl(`rl:${key}`);
    expect(before).toBeLessThanOrEqual(4);
    const d1 = await rl.hit(key, 1, 5);
    expect(d1.allowed).toBe(false);
    expect(await redis.ttl(`rl:${key}`)).toBeLessThanOrEqual(before);
    expect(d1.retryAfterSeconds).toBeLessThanOrEqual(before + 1);
    await sleep(1100);
    const d2 = await rl.hit(key, 1, 5);
    expect(d2.allowed).toBe(false);
    expect(d2.retryAfterSeconds).toBeLessThanOrEqual(d1.retryAfterSeconds - 1);
  });

  it('reset clears the counter', async () => {
    const key = `${prefix}reset`;
    await rl.hit(key, 1, 60);
    await rl.reset(key);
    expect((await rl.hit(key, 1, 60)).allowed).toBe(true);
  });
  it('peek is read-only: it never creates, counts or extends a key, and blocks exactly when the count reaches the limit', async () => {
    const key = `${prefix}peek`;
    expect(await rl.peek(key, 3)).toEqual({ blocked: false, retryAfterSeconds: 0 });
    expect(await redis.exists(`rl:${key}`)).toBe(0); // peek created nothing
    await rl.hit(key, 3, 60);
    await rl.hit(key, 3, 60);
    expect((await rl.peek(key, 3)).blocked).toBe(false);
    await rl.hit(key, 3, 60);
    const ttlBefore = await redis.ttl(`rl:${key}`);
    const p = await rl.peek(key, 3);
    expect(p.blocked).toBe(true);
    expect(p.retryAfterSeconds).toBeGreaterThan(0);
    expect(p.retryAfterSeconds).toBeLessThanOrEqual(60);
    expect(await redis.get(`rl:${key}`)).toBe('3'); // peeking did not count
    expect(await redis.ttl(`rl:${key}`)).toBeLessThanOrEqual(ttlBefore);
  });

  it('peek blocks again only while the window lasts', async () => {
    const key = `${prefix}peek-expiry`;
    await rl.hit(key, 1, 1);
    expect((await rl.peek(key, 1)).blocked).toBe(true);
    await new Promise((r) => setTimeout(r, 1200));
    expect((await rl.peek(key, 1)).blocked).toBe(false);
  });
  describe('reserve / refund / TTL repair', () => {
    const e = (key: string, limit = 10, windowSeconds = 60) => ({ key, limit, windowSeconds });

    it('50 parallel reservations on one key let exactly `limit` through', async () => {
      const key = `${prefix}par`;
      const results = await Promise.all(Array.from({ length: 50 }, () => rl.reserve([e(key, 10)])));
      expect(results.filter((r) => !r.blocked)).toHaveLength(10);
      expect(results.filter((r) => r.blocked)).toHaveLength(40);
      expect(await redis.get(`rl:${key}`)).toBe('10'); // blocked attempts did not increment
      expect(results.filter((r) => r.reachedLimit[0])).toHaveLength(1); // exactly one reservation brought it to the limit
      expect(results.find((r) => r.blocked)!.retryAfterSeconds).toBeGreaterThan(0);
    });

    it('is all-or-nothing over several keys: one full key blocks and nothing is counted on the others', async () => {
      const a = `${prefix}multi-a`;
      const b = `${prefix}multi-b`;
      await rl.reserve([e(a, 1)]);
      const r = await rl.reserve([e(b, 5), e(a, 1)]);
      expect(r.blocked).toBe(true);
      expect(await redis.get(`rl:${b}`)).toBeNull();
      const ok = await rl.reserve([e(b, 2), e(`${prefix}multi-c`, 1)]);
      expect(ok).toMatchObject({ blocked: false, reachedLimit: [false, true] });
    });

    it('retryAfter is the largest remaining TTL of the blocked keys', async () => {
      const a = `${prefix}ra-a`;
      const b = `${prefix}ra-b`;
      await rl.reserve([e(a, 1, 30), e(b, 1, 600)]);
      const r = await rl.reserve([e(a, 1, 30), e(b, 1, 600)]);
      expect(r.blocked).toBe(true);
      expect(r.retryAfterSeconds).toBeGreaterThan(30);
      expect(r.retryAfterSeconds).toBeLessThanOrEqual(600);
    });

    it('refund gives one back, never goes below zero and ignores missing keys', async () => {
      const key = `${prefix}refund`;
      await rl.reserve([e(key, 10)]);
      await rl.reserve([e(key, 10)]);
      await rl.refund([key]);
      expect(await redis.get(`rl:${key}`)).toBe('1');
      await rl.refund([key, key]);
      await rl.refund([key]);
      expect(await redis.get(`rl:${key}`)).toBe('0');
      await rl.refund([`${prefix}never-existed`]);
      expect(await redis.exists(`rl:${prefix}never-existed`)).toBe(0);
    });

    it('a counter without a TTL never blocks forever: peek ignores it, reserve repairs the TTL (and blocks only for one window)', async () => {
      const key = `${prefix}nottl`;
      await redis.set(`rl:${key}`, '99'); // no expiry
      expect(await rl.peek(key, 5)).toEqual({ blocked: false, retryAfterSeconds: 0 });
      const r = await rl.reserve([e(key, 5, 40)]);
      expect(r.blocked).toBe(true);
      const ttl = await redis.ttl(`rl:${key}`);
      expect(ttl).toBeGreaterThan(0);
      expect(ttl).toBeLessThanOrEqual(40);
      const under = `${prefix}nottl2`;
      await redis.set(`rl:${under}`, '2');
      await rl.reserve([e(under, 5, 40)]);
      expect(await redis.ttl(`rl:${under}`)).toBeGreaterThan(0);
    });

    it('the window expires and counting restarts', async () => {
      const key = `${prefix}win`;
      await rl.reserve([e(key, 1, 1)]);
      expect((await rl.reserve([e(key, 1, 1)])).blocked).toBe(true);
      await new Promise((r) => setTimeout(r, 1300));
      expect((await rl.reserve([e(key, 1, 1)])).blocked).toBe(false);
    });

    it('rejects invalid entries', async () => {
      await expect(rl.reserve([])).rejects.toThrow();
      await expect(rl.reserve([e('k', 0)])).rejects.toThrow();
    });
  });
});
