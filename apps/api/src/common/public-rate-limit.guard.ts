import { CanActivate, ExecutionContext, Inject, Injectable } from '@nestjs/common';
import { Redis } from 'ioredis';
import { REDIS } from './redis.module.js';
import { rateLimitWait, tooManyRequests } from './rate-limit.js';

/** Token-free search/lookup requests allowed per IP per minute (scraping guard; far above normal browsing). */
export const PUBLIC_LOOKUP_LIMIT_PER_MIN = 300;

@Injectable()
export class PublicRateLimitGuard implements CanActivate {
  constructor(@Inject(REDIS) private readonly redis: Redis) {}

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    const req = ctx.switchToHttp().getRequest<{ ip?: string }>();
    let wait = 0;
    try {
      wait = await rateLimitWait(this.redis, `ratelimit:public-lookup:${req.ip ?? 'unknown'}`, PUBLIC_LOOKUP_LIMIT_PER_MIN, 60);
    } catch {
      return true; // a Redis outage must not take the public marketplace down
    }
    if (wait) throw tooManyRequests();
    return true;
  }
}
