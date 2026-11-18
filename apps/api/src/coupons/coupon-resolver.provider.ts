import type { Provider } from '@nestjs/common';
import type { Types } from 'mongoose';
import { COUPON_RESOLVER, type CouponResolver } from '../pricing/pricing.tokens.js';
import { CouponsService } from './coupons.service.js';

/** Adapts `CouponsService.resolve` to the resolver the pricing service injects. Usable codes only; reasons are shown by `/coupons/check`. */
export const couponResolverProvider: Provider = {
  provide: COUPON_RESOLVER,
  inject: [CouponsService],
  useFactory: (coupons: CouponsService): CouponResolver => ({
    async resolve(user, code, ctx) {
      const r = await coupons.resolve(user as { _id: Types.ObjectId }, code, { service: 'space_booking', ...ctx });
      return r.ok ? { type: r.discountType, value: r.discountValue, maxDiscount: r.maximumDiscountAmount, couponId: r.couponId } : null;
    },
  }),
};
