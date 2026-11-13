import { Inject, Injectable, Logger } from '@nestjs/common';
import type Redis from 'ioredis';
import { AppError } from '../common/errors';
import { logRedisFailure } from './redis-errors';
import { REDIS } from './redis.token';

export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  retryAfterSeconds: number;
}

// Fixed window; INCR + EXPIRE + TTL run atomically in one script.
const HIT_SCRIPT = `
local c = redis.call('INCR', KEYS[1])
if c == 1 then redis.call('EXPIRE', KEYS[1], ARGV[1]) end
local ttl = redis.call('TTL', KEYS[1])
if ttl < 0 then
  redis.call('EXPIRE', KEYS[1], ARGV[1])
  ttl = tonumber(ARGV[1])
end
return {c, ttl}
`;

// Read-only twin of HIT_SCRIPT: current count and remaining TTL, nothing is created or extended.
export const PEEK_SCRIPT = `
local c = tonumber(redis.call('GET', KEYS[1]) or '0')
return {c, redis.call('TTL', KEYS[1])}
`;

/**
 * Atomic check-and-count over N keys. KEYS: counters; ARGV: [limit1, window1, limit2, window2, ...].
 * If ANY counter is already at/over its limit nothing is incremented and {1, maxRemainingTtl} is returned
 * (a counter without a TTL gets one, so it can never block forever). Otherwise every counter is incremented
 * (EXPIRE on first increment or when the TTL is missing) and {0, 0, atLimit1, atLimit2, ...} says which counters
 * this reservation brought up to their limit.
 */
export const RESERVE_SCRIPT = `
local blocked = false
local worst = 0
for i = 1, #KEYS do
  local c = tonumber(redis.call('GET', KEYS[i]) or '0')
  if c >= tonumber(ARGV[2 * i - 1]) then
    local ttl = redis.call('TTL', KEYS[i])
    if ttl < 0 then
      redis.call('EXPIRE', KEYS[i], ARGV[2 * i])
      ttl = tonumber(ARGV[2 * i])
    end
    if ttl > worst then worst = ttl end
    blocked = true
  end
end
if blocked then return {1, worst} end
local out = {0, 0}
for i = 1, #KEYS do
  local c = redis.call('INCR', KEYS[i])
  if c == 1 or redis.call('TTL', KEYS[i]) < 0 then redis.call('EXPIRE', KEYS[i], ARGV[2 * i]) end
  out[#out + 1] = (c >= tonumber(ARGV[2 * i - 1])) and 1 or 0
end
return out
`;

/** KEYS: counters. Gives back one reservation: DECR only if the key exists and is above 0 (never negative). */
export const REFUND_SCRIPT = `
for i = 1, #KEYS do
  local c = tonumber(redis.call('GET', KEYS[i]) or '0')
  if c > 0 then redis.call('DECR', KEYS[i]) end
end
return 1
`;

export class RateLimiterUnavailableError extends AppError {
  constructor() {
    super('SERVICE_UNAVAILABLE', 503);
  }
}

const NS = 'rl:';
const logger = new Logger('RateLimiter');

/** Logs only the error class name: messages can embed URLs or credentials. */
function unavailable(err: unknown): RateLimiterUnavailableError {
  logRedisFailure(logger, err);
  return new RateLimiterUnavailableError();
}

@Injectable()
export class RateLimiter {
  constructor(@Inject(REDIS) private readonly redis: Redis) {}

  /** Fails closed (RateLimiterUnavailableError); callers must not catch-and-allow. */
  async hit(key: string, limit: number, windowSeconds: number): Promise<RateLimitResult> {
    if (!Number.isSafeInteger(limit) || limit <= 0 || !Number.isSafeInteger(windowSeconds) || windowSeconds <= 0) {
      throw new Error('RateLimiter: invalid limit/window');
    }
    let count: number;
    let ttl: number;
    try {
      [count, ttl] = (await this.redis.eval(HIT_SCRIPT, 1, NS + key, String(windowSeconds))) as [number, number];
    } catch (err) {
      throw unavailable(err);
    }
    const allowed = count <= limit;
    return {
      allowed,
      remaining: Math.max(0, limit - count),
      retryAfterSeconds: allowed ? 0 : Math.max(1, ttl),
    };
  }

  /**
   * Read-only check: `blocked` once the counter has reached `limit` (so `limit` recorded hits lock the key).
   * Lets a caller count only some outcomes (e.g. login failures) with `hit` while checking before every attempt.
   * Same `rl:` namespace; fails closed.
   */
  async peek(key: string, limit: number): Promise<{ blocked: boolean; retryAfterSeconds: number }> {
    if (!Number.isSafeInteger(limit) || limit <= 0) throw new Error('RateLimiter: invalid limit');
    let count: number;
    let ttl: number;
    try {
      [count, ttl] = (await this.redis.eval(PEEK_SCRIPT, 1, NS + key)) as [number, number];
    } catch (err) {
      throw unavailable(err);
    }
    // A counter without a TTL (ttl < 0) would block forever: it does not block; reserve()/hit() repair the TTL.
    const blocked = count >= limit && ttl >= 0;
    return { blocked, retryAfterSeconds: blocked ? Math.max(1, ttl) : 0 };
  }

  /**
   * Atomically refuses (when any counter is already at its limit) or counts one attempt on every entry. Use it
   * BEFORE the work being limited so parallel bursts cannot overshoot; call refund() for outcomes that must not
   * count. Fails closed.
   */
  async reserve(
    entries: { key: string; limit: number; windowSeconds: number }[],
  ): Promise<{ blocked: boolean; retryAfterSeconds: number; reachedLimit: boolean[] }> {
    if (!entries.length || entries.some((e) => !Number.isSafeInteger(e.limit) || e.limit <= 0 || !Number.isSafeInteger(e.windowSeconds) || e.windowSeconds <= 0)) {
      throw new Error('RateLimiter: invalid reserve entries');
    }
    let res: number[];
    try {
      res = (await this.redis.eval(
        RESERVE_SCRIPT,
        entries.length,
        ...entries.map((e) => NS + e.key),
        ...entries.flatMap((e) => [String(e.limit), String(e.windowSeconds)]),
      )) as number[];
    } catch (err) {
      throw unavailable(err);
    }
    if (res[0] === 1) return { blocked: true, retryAfterSeconds: Math.max(1, res[1]), reachedLimit: entries.map(() => false) };
    return { blocked: false, retryAfterSeconds: 0, reachedLimit: entries.map((_, i) => res[2 + i] === 1) };
  }

  /** Gives back one reservation per key (never below 0). Fails closed like the rest; callers may choose to ignore it. */
  async refund(keys: string[]): Promise<void> {
    if (!keys.length) return;
    try {
      await this.redis.eval(REFUND_SCRIPT, keys.length, ...keys.map((k) => NS + k));
    } catch (err) {
      throw unavailable(err);
    }
  }

  /** Fails closed (RateLimiterUnavailableError); callers must not catch-and-allow. */
  async reset(key: string): Promise<void> {
    try {
      await this.redis.del(NS + key);
    } catch (err) {
      throw unavailable(err);
    }
  }
}
