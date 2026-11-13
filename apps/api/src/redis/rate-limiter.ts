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
    const blocked = count >= limit;
    return { blocked, retryAfterSeconds: blocked ? Math.max(1, ttl) : 0 };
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
