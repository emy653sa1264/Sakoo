import { Body, Controller, HttpCode, Inject, Post } from '@nestjs/common';
import { Redis } from 'ioredis';
import { CouponCheckInput } from '@seko/shared';
import { CurrentUser } from '../auth/current-user.decorator.js';
import type { UserDocument } from '../users/user.schema.js';
import { parse } from '../common/zod.js';
import { REDIS } from '../common/redis.module.js';
import { rateLimitWait, tooManyRequests } from '../common/rate-limit.js';
import { CouponsService } from './coupons.service.js';

/** Checks per user per minute: stops code guessing. */
export const COUPON_CHECK_LIMIT_PER_MIN = 20;

@Controller('coupons')
export class CouponsController {
  constructor(
    private readonly coupons: CouponsService,
    @Inject(REDIS) private readonly redis: Redis,
  ) {}

  /** Side-effect-free eligibility check for the checkout coupon box. Signed-in users only. */
  @Post('check')
  @HttpCode(200)
  async check(@CurrentUser() user: UserDocument, @Body() body: unknown) {
    const { code, spaceId, originalPrice } = parse(CouponCheckInput, body);
    if (await rateLimitWait(this.redis, `ratelimit:coupon-check:${user.id}`, COUPON_CHECK_LIMIT_PER_MIN, 60)) throw tooManyRequests();
    return this.coupons.check(user, code, spaceId, originalPrice);
  }
}
