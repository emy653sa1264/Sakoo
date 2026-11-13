import { Logger } from '@nestjs/common';
import type Redis from 'ioredis';
import { AppError } from '../src/common/errors';
import { createRedis } from '../src/redis';
import { SessionStore } from '../src/auth/session.store';
import { TEST_DBS, cleanTestKeys, connectTestRedis, dropTestRedis, scanKeys } from './helpers/redis';
import { loadTestEnv } from './helpers/env';

loadTestEnv();

const DAY = 86_400;

describe('SessionStore (real Redis)', () => {
  let redis: Redis;
  let store: SessionStore;
  let clock = Date.now();
  const GRACE_MS = 10_000;

  beforeAll(async () => {
    redis = await connectTestRedis(TEST_DBS.sessionStore);
    store = new SessionStore(redis, { now: () => clock });
  });
  afterAll(async () => dropTestRedis(redis));
  beforeEach(async () => {
    clock = Date.now();
    await cleanTestKeys(redis);
  });

  it('create stores the hash and the user set, both with a 30 day TTL', async () => {
    const { sid, jti } = await store.create('u1', { ua: 'jest-agent', ip: '203.0.113.5' });
    expect(sid).toMatch(/^[A-Za-z0-9_-]{32}$/);
    expect(jti).toMatch(/^[A-Za-z0-9_-]{24}$/);
    const h = await redis.hgetall(`sess:${sid}`);
    expect(h).toMatchObject({ userId: 'u1', jti, ua: 'jest-agent', ip: '203.0.113.5' });
    expect(Number(h.createdAt)).toBe(clock);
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

  it('rotate records prev jti and rotatedAt (ms) on every successful rotation', async () => {
    const { sid, jti } = await store.create('u1');
    const { newJti } = (await store.rotate(sid, jti)) as { newJti: string };
    expect(await redis.hmget(`sess:${sid}`, 'jti', 'prev', 'rotatedAt')).toEqual([newJti, jti, String(clock)]);
  });

  it('GRACE: the previous jti presented within 10 s gets the CURRENT jti back, nothing rotates, and it is repeatable', async () => {
    const { sid, jti } = await store.create('u1');
    const { newJti } = (await store.rotate(sid, jti)) as { newJti: string };
    clock += GRACE_MS - 1;
    for (let i = 0; i < 3; i++) expect(await store.rotate(sid, jti)).toEqual({ newJti, grace: true });
    expect(await redis.hget(`sess:${sid}`, 'jti')).toBe(newJti);
    expect(await store.isActive(sid)).toBe(true);
    expect(await store.rotate(sid, newJti)).toEqual({ newJti: expect.any(String) }); // the real chain still works
  });

  it('reuse of the previous jti AFTER the 10 s window is REUSED and destroys the whole session (hash and set entry)', async () => {
    const { sid, jti } = await store.create('u1');
    const keep = await store.create('u1'); // a different session of the same user must survive
    const { newJti } = (await store.rotate(sid, jti)) as { newJti: string };
    clock += GRACE_MS + 1;
    expect(await store.rotate(sid, jti)).toBe('REUSED');
    expect(await store.isActive(sid)).toBe(false);
    expect(await redis.exists(`sess:${sid}`)).toBe(0);
    expect(await redis.sismember('user_sessions:u1', sid)).toBe(0);
    expect(await store.rotate(sid, newJti)).toBe('MISSING'); // the new token died with the family
    expect(await store.isActive(keep.sid)).toBe(true);
  });

  it('a NEGATIVE clock delta (clock stepped back) is not grace: REUSED', async () => {
    const { sid, jti } = await store.create('u1');
    await store.rotate(sid, jti);
    clock -= 60_000; // skew / NTP step: now - rotatedAt = -60 s must NOT satisfy the grace check
    expect(await store.rotate(sid, jti)).toBe('REUSED');
    expect(await store.isActive(sid)).toBe(false);
  });

  it('a delta of exactly 0 and exactly graceMs is still grace (boundaries inclusive)', async () => {
    const a = await store.create('u1');
    const ra = (await store.rotate(a.sid, a.jti)) as { newJti: string };
    expect(await store.rotate(a.sid, a.jti)).toEqual({ newJti: ra.newJti, grace: true });
    clock += GRACE_MS;
    expect(await store.rotate(a.sid, a.jti)).toEqual({ newJti: ra.newJti, grace: true });
  });

  describe('absolute lifetime (90 days from createdAt)', () => {
    const ABS = 90 * DAY * 1000;
    it('createdAt comes from the injected clock', async () => {
      const { sid } = await store.create('u1');
      expect(await redis.hget(`sess:${sid}`, 'createdAt')).toBe(String(clock));
    });

    it('rotation inside the lifetime works but never extends the TTL beyond the absolute end', async () => {
      const { sid, jti } = await store.create('u1');
      clock += ABS - 2 * DAY * 1000; // two days left
      const r = await store.rotate(sid, jti);
      expect(r).toEqual({ newJti: expect.any(String) });
      const ttl = await redis.ttl(`sess:${sid}`);
      expect(ttl).toBeGreaterThan(2 * DAY - 10);
      expect(ttl).toBeLessThanOrEqual(2 * DAY);
    });

    it('rotation at or past 90 days is MISSING and the session is deleted (hash and set entry)', async () => {
      const { sid, jti } = await store.create('u1');
      clock += ABS;
      expect(await store.rotate(sid, jti)).toBe('MISSING');
      expect(await redis.exists(`sess:${sid}`)).toBe(0);
      expect(await redis.sismember('user_sessions:u1', sid)).toBe(0);
    });

    it('a grace-window retry past the absolute end is also refused', async () => {
      const { sid, jti } = await store.create('u1');
      clock += ABS - 1000;
      await store.rotate(sid, jti);
      clock += 2000;
      expect(await store.rotate(sid, jti)).toBe('MISSING');
      expect(await store.isActive(sid)).toBe(false);
    });
  });

  describe('per-user session cap (10)', () => {
    it('the 11th and 12th login evict the OLDEST live sessions', async () => {
      const made: string[] = [];
      for (let i = 0; i < 12; i++) {
        clock += 1000;
        made.push((await store.create('u1')).sid);
      }
      expect(await redis.scard('user_sessions:u1')).toBe(10);
      for (const sid of made.slice(0, 2)) {
        expect(await store.isActive(sid)).toBe(false);
        expect(await redis.sismember('user_sessions:u1', sid)).toBe(0);
      }
      for (const sid of made.slice(2)) expect(await store.isActive(sid)).toBe(true);
    });

    it('dead sids are pruned from the set first, so they do not cost a live session a slot', async () => {
      const made: string[] = [];
      for (let i = 0; i < 10; i++) {
        clock += 1000;
        made.push((await store.create('u1')).sid);
      }
      await redis.del(`sess:${made[5]}`, `sess:${made[6]}`); // expired / revoked elsewhere, still in the set
      clock += 1000;
      const fresh = await store.create('u1');
      const members = await redis.smembers('user_sessions:u1');
      expect(members).toHaveLength(9);
      expect(members).not.toContain(made[5]);
      expect(members).toContain(fresh.sid);
      expect(await store.isActive(made[0])).toBe(true); // nothing live was evicted
    });

    it('other users are unaffected by the cap', async () => {
      const other = await store.create('u2');
      for (let i = 0; i < 12; i++) {
        clock += 1000;
        await store.create('u1');
      }
      expect(await store.isActive(other.sid)).toBe(true);
    });

    it('parallel logins never leave more than 10 live sessions', async () => {
      await Promise.all(Array.from({ length: 25 }, () => store.create('u1')));
      expect(await redis.scard('user_sessions:u1')).toBe(10);
      const live = await scanKeys(redis, 'sess:*');
      expect(live).toHaveLength(10);
    });

    it('sessions past their absolute lifetime in the set are pruned (not counted as live)', async () => {
      const old = await store.create('u1');
      clock += 91 * DAY * 1000;
      await store.create('u1');
      expect(await redis.sismember('user_sessions:u1', old.sid)).toBe(0);
      expect(await redis.exists(`sess:${old.sid}`)).toBe(0);
    });
  });

  it('a token two rotations old is REUSED even inside the window', async () => {
    const { sid, jti } = await store.create('u1');
    const r1 = (await store.rotate(sid, jti)) as { newJti: string };
    await store.rotate(sid, r1.newJti);
    expect(await store.rotate(sid, jti)).toBe('REUSED');
    expect(await store.isActive(sid)).toBe(false);
  });

  it('an unrelated or forged jti is REUSED immediately (no grace for strangers)', async () => {
    const { sid, jti } = await store.create('u1');
    await store.rotate(sid, jti);
    expect(await store.rotate(sid, 'x'.repeat(24))).toBe('REUSED');
    expect(await store.isActive(sid)).toBe(false);
  });

  it('a session that never rotated has no prev: nothing but its own jti is accepted', async () => {
    const { sid } = await store.create('u1');
    expect(await store.rotate(sid, 'x'.repeat(24))).toBe('REUSED');
  });

  it('MISSING for unknown, malformed or empty input', async () => {
    expect(await store.rotate('A'.repeat(32), 'whatever')).toBe('MISSING');
    expect(await store.rotate('sess:evil*', 'x')).toBe('MISSING');
    expect(await store.rotate('', '')).toBe('MISSING');
    const { sid } = await store.create('u1');
    expect(await store.rotate(sid, '')).toBe('MISSING');
    expect(await store.isActive(sid)).toBe(true); // an empty jti must not destroy anything
  });

  it('two parallel rotations with the same jti: one rotates, the other gets GRACE, the session survives', async () => {
    for (let round = 0; round < 25; round++) {
      const { sid, jti } = await store.create('u1');
      const results = await Promise.all([store.rotate(sid, jti), store.rotate(sid, jti)]);
      const rotated = results.filter((r) => typeof r === 'object' && !('grace' in r));
      const grace = results.filter((r) => typeof r === 'object' && 'grace' in r);
      expect(rotated).toHaveLength(1);
      expect(grace).toHaveLength(1);
      // both callers end up holding the same, current jti
      expect((grace[0] as { newJti: string }).newJti).toBe((rotated[0] as { newJti: string }).newJti);
      expect(await store.isActive(sid)).toBe(true);
      expect(await redis.hget(`sess:${sid}`, 'jti')).toBe((rotated[0] as { newJti: string }).newJti);
    }
  });

  it('many parallel rotations with the same jti: exactly one rotation, the rest GRACE, session intact', async () => {
    const { sid, jti } = await store.create('u1');
    const results = await Promise.all(Array.from({ length: 12 }, () => store.rotate(sid, jti)));
    expect(results.filter((r) => typeof r === 'object' && !('grace' in r))).toHaveLength(1);
    expect(results.filter((r) => typeof r === 'object' && 'grace' in r)).toHaveLength(11);
    expect(await store.isActive(sid)).toBe(true);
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
