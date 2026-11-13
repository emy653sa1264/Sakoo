import type Redis from 'ioredis';
import { Controller, Get, INestApplication, Logger } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppExceptionFilter } from '../src/common/http-exception.filter';
import { messages } from '../src/common/messages.fa';
import { RateLimiter, RateLimiterUnavailableError } from '../src/redis/rate-limiter';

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

describe('RateLimiter hardening', () => {
  it('logs only the underlying error name, never its message', async () => {
    const spy = jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    try {
      class FooError extends Error {}
      const secret = 'redis://user:pw@host';
      const rl = new RateLimiter({
        eval: async () => {
          throw new FooError(secret);
        },
      } as unknown as Redis);
      await expect(rl.hit('k', 1, 60)).rejects.toBeInstanceOf(RateLimiterUnavailableError);
      const text = spy.mock.calls.map((c) => String(c[0])).join(' ');
      expect(text).toContain('Error');
      expect(text).not.toContain(secret);
      expect(text).not.toContain('pw');
    } finally {
      spy.mockRestore();
    }
  });

  const failing = () =>
    new RateLimiter({
      eval: async () => {
        throw new Error("Stream isn't writeable and enableOfflineQueue options is false");
      },
      del: async () => {
        throw new Error('down');
      },
    } as unknown as Redis);

  it('fails closed with RateLimiterUnavailableError (503) when Redis errors', async () => {
    const err = await failing().hit('k', 5, 60).catch((e) => e);
    expect(err).toBeInstanceOf(RateLimiterUnavailableError);
    expect(err).toMatchObject({ status: 503, code: 'SERVICE_UNAVAILABLE' });
    await expect(failing().reset('k')).rejects.toBeInstanceOf(RateLimiterUnavailableError);
  });

  it.each([[0, 60], [-1, 60], [1.5, 60], [NaN, 60], [5, 0], [5, -1], [5, 1.5], [5, NaN]])(
    'rejects invalid limit/window (%p, %p)',
    async (limit, window) => {
      const rl = new RateLimiter(new FakeRedis() as unknown as Redis);
      await expect(rl.hit('k', limit, window)).rejects.toThrow('RateLimiter: invalid limit/window');
    },
  );

  it('prefixes keys with rl:', async () => {
    const evalFn = jest.fn(async (..._a: unknown[]) => [1, 60]);
    const del = jest.fn(async () => 1);
    const rl = new RateLimiter({ eval: evalFn, del } as unknown as Redis);
    await rl.hit('x', 1, 60);
    await rl.reset('x');
    expect(evalFn.mock.calls[0][2]).toBe('rl:x');
    expect(del).toHaveBeenCalledWith('rl:x');
  });

  it('returns HTTP 503 with the catalog body and no ioredis text', async () => {
    const rl = failing();
    @Controller('t')
    class C {
      @Get() async get() {
        await rl.hit('k', 5, 60);
        return {};
      }
    }
    const mod = await Test.createTestingModule({ controllers: [C] }).compile();
    const app: INestApplication = mod.createNestApplication({ logger: false });
    app.useGlobalFilters(new AppExceptionFilter());
    await app.init();
    try {
      const res = await request(app.getHttpServer()).get('/t').expect(503);
      expect(res.body).toEqual({ code: 'SERVICE_UNAVAILABLE', message: messages.SERVICE_UNAVAILABLE });
      expect(JSON.stringify(res.body)).not.toMatch(/Stream|ioredis|enableOfflineQueue/);
    } finally {
      await app.close();
    }
  });
});

describe('RateLimiter.peek (fakes)', () => {
  it('fails closed with 503 and logs the class only when Redis is down', async () => {
    const spy = jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    try {
      const rl = new RateLimiter({ eval: async () => { throw new Error('boom redis://u:secret@h'); } } as unknown as Redis);
      await expect(rl.peek('k', 3)).rejects.toBeInstanceOf(RateLimiterUnavailableError);
      expect(JSON.stringify(spy.mock.calls)).not.toContain('secret');
    } finally {
      spy.mockRestore();
    }
  });

  it('rejects an invalid limit', async () => {
    const rl = new RateLimiter({} as unknown as Redis);
    await expect(rl.peek('k', 0)).rejects.toThrow();
    await expect(rl.peek('k', 1.5)).rejects.toThrow();
  });
});
