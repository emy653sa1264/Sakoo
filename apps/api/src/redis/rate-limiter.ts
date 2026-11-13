import { Inject, Injectable, Logger } from '@nestjs/common';
import type Redis from 'ioredis';
import { AppError } from '../common/errors';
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

export class RateLimiterUnavailableError extends AppError {
  constructor() {
    super('SERVICE_UNAVAILABLE', 503);
  }
}

const NS = 'rl:';
const logger = new Logger('RateLimiter');

/** Logs only the error class name: messages can embed URLs or credentials. */
function unavailable(err: unknown): RateLimiterUnavailableError {
  logger.error(`redis unavailable: ${err instanceof Error ? err.name : typeof err}`);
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

  /** Fails closed (RateLimiterUnavailableError); callers must not catch-and-allow. */
  async reset(key: string): Promise<void> {
    try {
      await this.redis.del(NS + key);
    } catch (err) {
      throw unavailable(err);
    }
  }
}
