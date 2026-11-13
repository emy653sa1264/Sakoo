import { resolve } from 'node:path';
import type Redis from 'ioredis';
import { createRedis } from '../src/redis';
import { RateLimiter } from '../src/redis/rate-limiter';

try {
  process.loadEnvFile(resolve(__dirname, '../../../.env'));
} catch {
  // rely on process environment
}

describe('RateLimiter (real Redis)', () => {
  let redis: Redis;
  let rl: RateLimiter;
  const prefix = `itest:rl:${process.pid}:${Date.now()}:`;

  beforeAll(async () => {
    redis = createRedis(process.env.REDIS_URL ?? 'redis://localhost:6379');
    // the shared client has no offline queue, so wait until it is connected
    if (redis.status !== 'ready') await new Promise<void>((r) => redis.once('ready', () => r()));
    rl = new RateLimiter(redis);
  });
  afterAll(async () => {
    try {
      const keys = await redis.keys(`rl:${prefix}*`);
      if (keys.length) await redis.del(...keys);
    } finally {
      redis.disconnect();
    }
  });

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
});
