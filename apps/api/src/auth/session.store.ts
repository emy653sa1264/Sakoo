import { randomBytes } from 'node:crypto';
import { Inject, Injectable, Logger, Optional } from '@nestjs/common';
import type Redis from 'ioredis';
import { AppError } from '../common/errors';
import { logRedisFailure } from '../redis/redis-errors';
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
/** A session dies this long after creation no matter how often it is rotated. */
export const ABSOLUTE_SESSION_MS = 90 * 24 * 3600 * 1000;
/** Live sessions per user; the 11th login evicts the oldest. */
export const MAX_SESSIONS_PER_USER = 10;

const SESS = 'sess:';
const USER_SESSIONS = 'user_sessions:';
const MAX_UA = 200;
const MAX_IP = 64;
const SID_RE = /^[A-Za-z0-9_-]{16,64}$/;
const USER_RE = /^[A-Za-z0-9_-]{1,64}$/;

/**
 * KEYS: [session hash]; ARGV: [presentedJti, newJti, ttlSeconds, userSessionsPrefix, sid, nowMs, graceMs, absoluteMs].
 * One atomic step, so two parallel rotations of the same token cannot both win:
 *   missing session, or older than absoluteMs since createdAt (deleted) -> {0}; rotation never extends the TTL past that end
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
local nowMs = tonumber(ARGV[6])
local ttl = tonumber(ARGV[3])
local created = tonumber(redis.call('HGET', KEYS[1], 'createdAt') or '')
if created then
  -- absolute lifetime: past it the session is gone, rotation or grace alike
  if (nowMs - created) >= tonumber(ARGV[8]) then
    redis.call('DEL', KEYS[1])
    if uid then redis.call('SREM', ARGV[4] .. uid, ARGV[5]) end
    return {0}
  end
  local remaining = math.ceil((created + tonumber(ARGV[8]) - nowMs) / 1000)
  if remaining < ttl then ttl = remaining end
  if ttl < 1 then ttl = 1 end
end
if cur == ARGV[1] then
  redis.call('HSET', KEYS[1], 'jti', ARGV[2], 'prev', cur, 'rotatedAt', ARGV[6])
  redis.call('EXPIRE', KEYS[1], ttl)
  if uid then redis.call('EXPIRE', ARGV[4] .. uid, ARGV[3]) end
  return {1, ARGV[2]}
end
local prev = redis.call('HGET', KEYS[1], 'prev')
local at = tonumber(redis.call('HGET', KEYS[1], 'rotatedAt') or '')
-- Grace needs 0 <= delta <= graceMs: a negative delta (clock stepped back / skew between instances) is NOT grace.
-- NOTE: with several API instances the clock should come from Redis TIME instead of the app server's Date.now().
if prev and prev == ARGV[1] and at then
  local delta = nowMs - at
  if delta >= 0 and delta <= tonumber(ARGV[7]) then return {3, cur} end
end
redis.call('DEL', KEYS[1])
if uid then redis.call('SREM', ARGV[4] .. uid, ARGV[5]) end
return {2}
`;

/**
 * KEYS: [session hash, user sessions set];
 * ARGV: [sid, userId, jti, createdAtMs, ua, ip, ttlSeconds, sessionPrefix, maxSessions, absoluteMs].
 * Atomic: prunes dead sids (hash gone, or older than absoluteMs) from the set, evicts the OLDEST live
 * sessions so that at most maxSessions remain INCLUDING the new one, then stores the new session.
 */
export const CREATE_SCRIPT = `
local now = tonumber(ARGV[4])
local abs = tonumber(ARGV[10])
local live = {}
for _, s in ipairs(redis.call('SMEMBERS', KEYS[2])) do
  local k = ARGV[8] .. s
  local c = tonumber(redis.call('HGET', k, 'createdAt') or '')
  if c and (now - c) < abs then
    live[#live + 1] = {s, c}
  else
    redis.call('DEL', k)
    redis.call('SREM', KEYS[2], s)
  end
end
table.sort(live, function(a, b) return a[2] < b[2] end)
local over = #live - (tonumber(ARGV[9]) - 1)
for i = 1, over do
  redis.call('DEL', ARGV[8] .. live[i][1])
  redis.call('SREM', KEYS[2], live[i][1])
end
redis.call('HSET', KEYS[1], 'userId', ARGV[2], 'jti', ARGV[3], 'createdAt', ARGV[4], 'ua', ARGV[5], 'ip', ARGV[6])
redis.call('EXPIRE', KEYS[1], ARGV[7])
redis.call('SADD', KEYS[2], ARGV[1])
redis.call('EXPIRE', KEYS[2], ARGV[7])
return 1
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
  logRedisFailure(logger, err);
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
    try {
      await this.redis.eval(
        CREATE_SCRIPT,
        2,
        SESS + sid,
        USER_SESSIONS + userId,
        sid,
        userId,
        jti,
        String(this.now()),
        typeof meta.ua === 'string' ? clean(meta.ua, MAX_UA) : '',
        typeof meta.ip === 'string' ? clean(meta.ip, MAX_IP) : '',
        String(REFRESH_TTL_SECONDS),
        SESS,
        String(MAX_SESSIONS_PER_USER),
        String(ABSOLUTE_SESSION_MS),
      );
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
        String(ABSOLUTE_SESSION_MS),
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
