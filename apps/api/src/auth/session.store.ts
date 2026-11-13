import { randomBytes } from 'node:crypto';
import { Inject, Injectable, Logger } from '@nestjs/common';
import type Redis from 'ioredis';
import { AppError } from '../common/errors';
import { REDIS } from '../redis/redis.token';
import { REFRESH_TTL_SECONDS } from './token.service';

export type RotateResult = { newJti: string } | 'REUSED' | 'MISSING';

const SESS = 'sess:';
const USER_SESSIONS = 'user_sessions:';
const MAX_UA = 200;
const MAX_IP = 64;
const SID_RE = /^[A-Za-z0-9_-]{16,64}$/;
const USER_RE = /^[A-Za-z0-9_-]{1,64}$/;

/**
 * KEYS: [session hash]; ARGV: [presentedJti, newJti, ttlSeconds, userSessionsPrefix, sid].
 * One atomic step, so two parallel rotations of the same token cannot both win:
 *   missing session        -> {0}
 *   jti matches            -> store the new jti, slide both TTLs, {1, newJti}
 *   jti differs (reuse of an already-rotated refresh token) -> the whole family is destroyed, {2}
 */
export const ROTATE_SCRIPT = `
local cur = redis.call('HGET', KEYS[1], 'jti')
if not cur then return {0} end
local uid = redis.call('HGET', KEYS[1], 'userId')
if cur == ARGV[1] then
  redis.call('HSET', KEYS[1], 'jti', ARGV[2])
  redis.call('EXPIRE', KEYS[1], ARGV[3])
  if uid then redis.call('EXPIRE', ARGV[4] .. uid, ARGV[3]) end
  return {1, ARGV[2]}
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
  constructor(@Inject(REDIS) private readonly redis: Redis) {}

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
      )) as [number, string?];
    } catch (err) {
      throw unavailable(err);
    }
    if (res[0] === 1) return { newJti };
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
