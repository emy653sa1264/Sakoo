import type Redis from 'ioredis';
import { RateLimiter } from '../src/redis/rate-limiter';

// Emulates the single Lua script RateLimiter evals: INCR, EXPIRE on first hit, TTL.
class FakeRedis {
  private counts = new Map<string, { n: number; expiresAt: number }>();
  async eval(_script: string, _numKeys: number, key: string, windowSeconds: string) {
    const now = Date.now();
    let e = this.counts.get(key);
    if (!e || e.expiresAt <= now) e = { n: 0, expiresAt: now + Number(windowSeconds) * 1000 };
    e.n += 1;
    this.counts.set(key, e);
    return [e.n, Math.ceil((e.expiresAt - now) / 1000)];
  }
  async del(key: string) {
    this.counts.delete(key);
    return 1;
  }
}

describe('RateLimiter (fake client)', () => {
  const make = () => new RateLimiter(new FakeRedis() as unknown as Redis);

  it('allows 5 hits then denies the 6th with retryAfterSeconds > 0', async () => {
    const rl = make();
    for (let i = 1; i <= 5; i++) {
      const r = await rl.hit('k', 5, 60);
      expect(r.allowed).toBe(true);
      expect(r.remaining).toBe(5 - i);
    }
    const denied = await rl.hit('k', 5, 60);
    expect(denied.allowed).toBe(false);
    expect(denied.remaining).toBe(0);
    expect(denied.retryAfterSeconds).toBeGreaterThan(0);
  });

  it('keeps keys independent', async () => {
    const rl = make();
    await rl.hit('a', 1, 60);
    expect((await rl.hit('a', 1, 60)).allowed).toBe(false);
    expect((await rl.hit('b', 1, 60)).allowed).toBe(true);
  });

  it('reset clears the counter', async () => {
    const rl = make();
    await rl.hit('a', 1, 60);
    await rl.reset('a');
    expect((await rl.hit('a', 1, 60)).allowed).toBe(true);
  });
});
