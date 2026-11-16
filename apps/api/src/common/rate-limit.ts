import type { Redis } from 'ioredis';
import { AppException } from './errors.js';

/**
 * Fixed-window counter: INCR and EXPIRE NX in one MULTI, so the key can never be left without a TTL.
 * Returns how many seconds to wait when more than `limit` hits arrived in `windowS`, or 0 when allowed.
 */
export async function rateLimitWait(redis: Redis, key: string, limit: number, windowS: number): Promise<number> {
  const res = (await redis.multi().incr(key).expire(key, windowS, 'NX').ttl(key).exec()) as [Error | null, number][];
  return res[0][1] > limit ? Math.max(1, res[2][1]) : 0;
}

export const tooManyRequests = () =>
  new AppException('TOO_MANY_REQUESTS', 'تعداد درخواست‌ها بیش از حد مجاز است. کمی بعد دوباره تلاش کنید.', 429);
