import type { PricingCoupon } from '@seko/shared';

/**
 * Injection token for the optional coupon resolver. The coupons module registers a provider under this token in
 * PricingModule; when none is registered, coupon codes are ignored by the pricing service.
 */
export const COUPON_RESOLVER = Symbol('COUPON_RESOLVER');

export interface CouponResolveContext {
  spaceId: string;
  sportId: string;
  originalPrice: number;
}

export type ResolvedCoupon = PricingCoupon & { couponId: string };

export interface CouponResolver {
  /** Returns the coupon to apply, or null when the code is not usable for this user and slot. */
  resolve(user: { _id: unknown }, code: string, ctx: CouponResolveContext): Promise<ResolvedCoupon | null>;
}
