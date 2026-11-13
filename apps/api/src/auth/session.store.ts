import { randomBytes } from 'node:crypto';
import { Inject, Injectable, Logger, Optional } from '@nestjs/common';
import type Redis from 'ioredis';
import { AppError } from '../common/errors';
import { REDIS } from '../redis/redis.token';
import { REFRESH_TTL_SECONDS } from './token.service';

/**
 * `{ newJti }` is a normal rotation. `{ newJti, grace: true }` means the caller presented the PREVIOUS jti inside
 * the grace window: no rotation happened and newJti is the CURRENT jti (idempotent retry after a lost response
 * or a concurrent refresh).
 */
export type RotateResult = { newJti: string; grace?: true } | 'REUSED' | 'MISSING';

export interface SessionStoreOptions {
  now?: () => number; // epoch ms; the clock is passed into the Lua script so tests can fake it
  graceMs?: number;
}
export const SESSION_OPTIONS = Symbol('SESSION_OPTIONS');
export const DEFAULT_GRACE_MS = 10_000;

const SESS = 'sess:';
const USER_SESSIONS = 'user_sessions:';
const MAX_UA = 200;
const MAX_IP = 64;
const SID_RE = /^[A-Za-z0-9_-]{16,64}$/;
const USER_RE = /^[A-Za-z0-9_-]{1,64}$/;

/**
 * KEYS: [session hash]; ARGV: [presentedJti, newJti, ttlSeconds, userSessionsPrefix, sid, nowMs, graceMs].
 * One atomic step, so two parallel rotations of the same token cannot both win:
 *   missing session                 -> {0}
 *   presented == current jti        -> store newJti, remember the old one as 'prev' with 'rotatedAt', slide TTLs, {1, newJti}
 *   presented == prev, rotated <= graceMs ago -> GRACE {3, currentJti}: nothing changes (idempotent, repeatable)
 *   anything else (older token, stranger, prev outside the window) -> the whole family is destroyed, {2}
 *
 * RESIDUAL RISK (accepted trade-off): a refresh token stolen and replayed within graceMs (10 s) of a rotation
 * obtains a valid pair for the current jti instead of triggering reuse detection. Replays after the window,
 * or of anything older than one generation, still destroy the session and are audited.
 */
export const ROTATE_SCRIPT = `
local cur = redis.call('HGET', KEYS[1], 'jti')
if not cur then return {0} end
local uid = redis.call('HGET', KEYS[1], 'userId')
if cur == ARGV[1] then
  redis.call('HSET', KEYS[1], 'jti', ARGV[2], 'prev', cur, 'rotatedAt', ARGV[6])
  redis.call('EXPIRE', KEYS[1], ARGV[3])
  if uid then redis.call('EXPIRE', ARGV[4] .. uid, ARGV[3]) end
  return {1, ARGV[2]}
end
local prev = redis.call('HGET', KEYS[1], 'prev')
local at = tonumber(redis.call('HGET', KEYS[1], 'rotatedAt') or '')
if prev and prev == ARGV[1] and at and (tonumber(ARGV[6]) - at) <= tonumber(ARGV[7]) then
  return {3, cur}
end
redis.call('DEL', KEYS[1])
if uid then redis.call('SREM', ARGV[4] .. uid, ARGV[5]) end
return {2}
`;

/** KEYS: [session hash]; ARGV: [userSessionsPrefix, sid]. */
export const REVOKE_SCRIPT = `
local uid = redis.call('HGET', KEYS[1], 'userId')
redis.call('DEL', KEYS[1])
if uid then redis.call('SREM', ARGV[1] .. uid, ARGV[2]) end
return 1
`;

/** KEYS: [user sessions set]; ARGV: [sessionPrefix]. Returns how many session hashes were deleted. */
export const REVOKE_ALL_SCRIPT = `
local sids = redis.call('SMEMBERS', KEYS[1])
local n = 0
for _, sid in ipairs(sids) do
  n = n + redis.call('DEL', ARGV[1] .. sid)
end
redis.call('DEL', KEYS[1])
return n
`;

const logger = new Logger('SessionStore');

/** Fails closed; logs only the error class (messages can embed URLs/credentials). */
function unavailable(err: unknown): AppError {
  logger.error(`redis unavailable: ${err instanceof Error ? err.name : typeof err}`);
  return new AppError('SERVICE_UNAVAILABLE', 503);
}

const clean = (v: string, max: number): string => v.replace(/[\u0000-\u001f\u007f]/g, ' ').slice(0, max);

@Injectable()
export class SessionStore {
  private readonly now: () => number;
  private readonly graceMs: number;

  constructor(
    @Inject(REDIS) private readonly redis: Redis,
    @Optional() @Inject(SESSION_OPTIONS) options?: SessionStoreOptions,
  ) {
    this.now = options?.now ?? Date.now;
    this.graceMs = options?.graceMs ?? DEFAULT_GRACE_MS;
  }

  async create(userId: string, meta: { ua?: string; ip?: string } = {}): Promise<{ sid: string; jti: string }> {
    if (typeof userId !== 'string' || !USER_RE.test(userId)) throw new Error('SessionStore: invalid user id');
    const sid = randomBytes(24).toString('base64url');
    const jti = randomBytes(18).toString('base64url');
    const key = SESS + sid;
    const setKey = USER_SESSIONS + userId;
    try {
      const res = await this.redis
        .multi()
        .hset(key, {
          userId,
          jti,
          createdAt: String(Date.now()),
          ua: typeof meta.ua === 'string' ? clean(meta.ua, MAX_UA) : '',
          ip: typeof meta.ip === 'string' ? clean(meta.ip, MAX_IP) : '',
        })
        .expire(key, REFRESH_TTL_SECONDS)
        .sadd(setKey, sid)
        .expire(setKey, REFRESH_TTL_SECONDS)
        .exec();
      if (!res || res.some(([e]) => e)) throw new Error('multi failed');
    } catch (err) {
      throw unavailable(err);
    }
    return { sid, jti };
  }

  async rotate(sid: string, presentedJti: string): Promise<RotateResult> {
    if (!SID_RE.test(String(sid)) || typeof presentedJti !== 'string' || presentedJti.length === 0) return 'MISSING';
    const newJti = randomBytes(18).toString('base64url');
    let res: [number, string?];
    try {
      res = (await this.redis.eval(
        ROTATE_SCRIPT,
        1,
        SESS + sid,
        presentedJti,
        newJti,
        String(REFRESH_TTL_SECONDS),
        USER_SESSIONS,
        sid,
        String(this.now()),
        String(this.graceMs),
      )) as [number, string?];
    } catch (err) {
      throw unavailable(err);
    }
    if (res[0] === 1) return { newJti };
    if (res[0] === 3 && typeof res[1] === 'string') return { newJti: res[1], grace: true };
    return res[0] === 2 ? 'REUSED' : 'MISSING';
  }

  async revoke(sid: string): Promise<void> {
    if (!SID_RE.test(String(sid))) return;
    try {
      await this.redis.eval(REVOKE_SCRIPT, 1, SESS + sid, USER_SESSIONS, sid);
    } catch (err) {
      throw unavailable(err);
    }
  }

  async revokeAll(userId: string): Promise<void> {
    if (typeof userId !== 'string' || !USER_RE.test(userId)) return;
    try {
      await this.redis.eval(REVOKE_ALL_SCRIPT, 1, USER_SESSIONS + userId, SESS);
    } catch (err) {
      throw unavailable(err);
    }
  }

  async isActive(sid: string): Promise<boolean> {
    if (!SID_RE.test(String(sid))) return false;
    try {
      return (await this.redis.exists(SESS + sid)) === 1;
    } catch (err) {
      throw unavailable(err);
    }
  }
}
