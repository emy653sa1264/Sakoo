import { Logger } from '@nestjs/common';
import type Redis from 'ioredis';
import { AppError } from '../src/common/errors';
import { createRedis } from '../src/redis';
import { SessionStore } from '../src/auth/session.store';
import { connectTestRedis, dropTestRedis } from './helpers/redis';
import { loadTestEnv } from './helpers/env';

loadTestEnv();

const DAY = 86_400;

describe('SessionStore (real Redis)', () => {
  let redis: Redis;
  let store: SessionStore;

  beforeAll(async () => {
    redis = await connectTestRedis();
    store = new SessionStore(redis);
  });
  afterAll(async () => dropTestRedis(redis));
  beforeEach(async () => void (await redis.flushdb()));

  it('create stores the hash and the user set, both with a 30 day TTL', async () => {
    const { sid, jti } = await store.create('u1', { ua: 'jest-agent', ip: '203.0.113.5' });
    expect(sid).toMatch(/^[A-Za-z0-9_-]{32}$/);
    expect(jti).toMatch(/^[A-Za-z0-9_-]{24}$/);
    const h = await redis.hgetall(`sess:${sid}`);
    expect(h).toMatchObject({ userId: 'u1', jti, ua: 'jest-agent', ip: '203.0.113.5' });
    expect(Number(h.createdAt)).toBeGreaterThan(Date.now() - 5000);
    expect(await redis.sismember('user_sessions:u1', sid)).toBe(1);
    for (const key of [`sess:${sid}`, 'user_sessions:u1']) {
      const ttl = await redis.ttl(key);
      expect(ttl).toBeGreaterThan(30 * DAY - 10);
      expect(ttl).toBeLessThanOrEqual(30 * DAY);
    }
    expect(await store.isActive(sid)).toBe(true);
  });

  it('create caps the user agent at 200 chars, strips control characters and tolerates missing meta', async () => {
    const a = await store.create('u1', { ua: `${'x'.repeat(500)}`, ip: '1.2.3.4' });
    expect((await redis.hget(`sess:${a.sid}`, 'ua'))!.length).toBe(200);
    const b = await store.create('u1', { ua: 'bad\r\nua\u0000', ip: undefined });
    expect(await redis.hget(`sess:${b.sid}`, 'ua')).toBe('bad  ua ');
    const c = await store.create('u1');
    expect(await redis.hget(`sess:${c.sid}`, 'ua')).toBe('');
    await expect(store.create('u1:evil', {})).rejects.toThrow();
  });

  it('every session id and jti is unique', async () => {
    const all = await Promise.all(Array.from({ length: 50 }, () => store.create('u1')));
    expect(new Set(all.map((s) => s.sid)).size).toBe(50);
    expect(new Set(all.map((s) => s.jti)).size).toBe(50);
  });

  it('rotate with the current jti returns a fresh jti, keeps the session and slides the TTL', async () => {
    const { sid, jti } = await store.create('u1');
    await redis.expire(`sess:${sid}`, 100);
    const r = await store.rotate(sid, jti);
    expect(r).toEqual({ newJti: expect.stringMatching(/^[A-Za-z0-9_-]{24}$/) });
    const { newJti } = r as { newJti: string };
    expect(newJti).not.toBe(jti);
    expect(await redis.hget(`sess:${sid}`, 'jti')).toBe(newJti);
    expect(await redis.ttl(`sess:${sid}`)).toBeGreaterThan(30 * DAY - 10);
    expect(await store.rotate(sid, newJti)).toEqual({ newJti: expect.any(String) }); // chain continues
  });

  it('reuse of an already-rotated jti is REUSED and destroys the whole session (hash and set entry)', async () => {
    const { sid, jti } = await store.create('u1');
    const keep = await store.create('u1'); // a different session of the same user must survive
    const { newJti } = (await store.rotate(sid, jti)) as { newJti: string };
    expect(await store.rotate(sid, jti)).toBe('REUSED');
    expect(await store.isActive(sid)).toBe(false);
    expect(await redis.exists(`sess:${sid}`)).toBe(0);
    expect(await redis.sismember('user_sessions:u1', sid)).toBe(0);
    expect(await store.rotate(sid, newJti)).toBe('MISSING'); // the new token died with the family
    expect(await store.isActive(keep.sid)).toBe(true);
  });

  it('MISSING for unknown, malformed or empty input', async () => {
    expect(await store.rotate('A'.repeat(32), 'whatever')).toBe('MISSING');
    expect(await store.rotate('sess:evil*', 'x')).toBe('MISSING');
    expect(await store.rotate('', '')).toBe('MISSING');
    const { sid } = await store.create('u1');
    expect(await store.rotate(sid, '')).toBe('MISSING');
    expect(await store.isActive(sid)).toBe(true); // an empty jti must not destroy anything
  });

  it('two parallel rotations with the same jti: exactly one wins, the other is REUSED, the session is gone', async () => {
    for (let round = 0; round < 25; round++) {
      const { sid, jti } = await store.create('u1');
      const results = await Promise.all([store.rotate(sid, jti), store.rotate(sid, jti)]);
      const wins = results.filter((r) => typeof r === 'object');
      expect(wins).toHaveLength(1);
      expect(results.filter((r) => r === 'REUSED')).toHaveLength(1);
      expect(await store.isActive(sid)).toBe(false);
      expect(await redis.sismember('user_sessions:u1', sid)).toBe(0);
      // the winner's fresh jti is useless now
      expect(await store.rotate(sid, (wins[0] as { newJti: string }).newJti)).toBe('MISSING');
    }
  });

  it('many parallel rotations still produce exactly one winner and one REUSED', async () => {
    const { sid, jti } = await store.create('u1');
    const results = await Promise.all(Array.from({ length: 12 }, () => store.rotate(sid, jti)));
    expect(results.filter((r) => typeof r === 'object')).toHaveLength(1);
    expect(results.filter((r) => r === 'REUSED')).toHaveLength(1);
    expect(results.filter((r) => r === 'MISSING')).toHaveLength(10);
    expect(await store.isActive(sid)).toBe(false);
  });

  it('revoke removes one session (idempotent) and leaves the others', async () => {
    const a = await store.create('u1');
    const b = await store.create('u1');
    await store.revoke(a.sid);
    await store.revoke(a.sid);
    await store.revoke('not a sid');
    expect(await store.isActive(a.sid)).toBe(false);
    expect(await redis.sismember('user_sessions:u1', a.sid)).toBe(0);
    expect(await store.isActive(b.sid)).toBe(true);
    expect(await store.rotate(a.sid, a.jti)).toBe('MISSING');
  });

  it('revokeAll kills every session of that user only, and the set', async () => {
    const mine = await Promise.all([store.create('u1'), store.create('u1'), store.create('u1')]);
    const other = await store.create('u2');
    await store.revokeAll('u1');
    for (const s of mine) expect(await store.isActive(s.sid)).toBe(false);
    expect(await redis.exists('user_sessions:u1')).toBe(0);
    expect(await store.isActive(other.sid)).toBe(true);
    await store.revokeAll('u1'); // idempotent
    await store.revokeAll('../u2'); // malformed id is a no-op
    expect(await store.isActive(other.sid)).toBe(true);
  });

  it('isActive rejects malformed ids without touching Redis keys outside sess:', async () => {
    await redis.set('sess:short', '1');
    expect(await store.isActive('short')).toBe(false);
    expect(await store.isActive('')).toBe(false);
    expect(await store.isActive(undefined as never)).toBe(false);
    expect(await store.isActive('A'.repeat(65))).toBe(false);
  });

  it('fails closed with 503 on every operation when Redis is unreachable, logging only the error class', async () => {
    const dead = createRedis('redis://127.0.0.1:1');
    const logSpy = jest.spyOn(Logger.prototype, 'error').mockImplementation();
    const s = new SessionStore(dead);
    const sid = 'A'.repeat(32);
    const ops: Array<() => Promise<unknown>> = [
      () => s.create('u1'),
      () => s.rotate(sid, 'j'),
      () => s.revoke(sid),
      () => s.revokeAll('u1'),
      () => s.isActive(sid),
    ];
    for (const op of ops) {
      const err = await op().then(() => null, (e: unknown) => e);
      expect(err).toBeInstanceOf(AppError);
      expect(err).toMatchObject({ code: 'SERVICE_UNAVAILABLE', status: 503 });
    }
    expect(String(logSpy.mock.calls[0][0])).toMatch(/^redis unavailable: \w+$/);
    logSpy.mockRestore();
    dead.disconnect();
  });
});
