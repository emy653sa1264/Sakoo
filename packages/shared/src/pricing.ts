/** The only price arithmetic in SEKO. Money is integer toman; discounts are floored; the result is never below 0. */

export interface PricingCoupon {
  type: 'percentage' | 'fixed_amount';
  value: number;
  maxDiscount?: number | null;
}

export interface PriceInput {
  originalPrice: number;
  clubOfferPercent?: number | null;
  coupon?: PricingCoupon | null;
  allowStacking: boolean;
}

export interface PriceBreakdown {
  originalPrice: number;
  clubDiscount: number;
  couponDiscount: number;
  totalDiscount: number;
  finalPayable: number;
  couponApplied: boolean;
  couponSkippedReason?: 'stacking_disabled' | 'no_effect';
}

const bad = (what: string): never => {
  throw new RangeError(`Invalid pricing input: ${what}`);
};
const money = (n: unknown, what: string) => (typeof n === 'number' && Number.isInteger(n) && n >= 0 ? n : bad(what));
const percent = (n: unknown, what: string) => (typeof n === 'number' && Number.isFinite(n) && n >= 0 && n <= 100 ? n : bad(what));

/** Discount of `percentValue` percent off `price`, floored. */
const percentOff = (price: number, percentValue: number) => Math.floor((price * percentValue) / 100);

/** Offer price after `percentValue`% off, floored on the discount (so the customer never pays less than the exact value). */
export function offerFinalPrice(original: number, percentValue: number): number {
  money(original, 'originalPrice');
  percent(percentValue, 'percent');
  return original - percentOff(original, percentValue);
}

function couponAmount(base: number, c: PricingCoupon): number {
  money(c.value, 'coupon.value');
  if (c.type !== 'percentage' && c.type !== 'fixed_amount') bad('coupon.type');
  if (c.maxDiscount != null) money(c.maxDiscount, 'coupon.maxDiscount');
  let amount = c.type === 'percentage' ? percentOff(base, percent(c.value, 'coupon.value')) : c.value;
  if (c.type === 'percentage' && c.maxDiscount != null) amount = Math.min(amount, c.maxDiscount);
  return Math.min(amount, base);
}

export function computePrice(input: PriceInput): PriceBreakdown {
  const originalPrice = money(input.originalPrice, 'originalPrice');
  const pct = input.clubOfferPercent == null ? 0 : percent(input.clubOfferPercent, 'clubOfferPercent');
  const coupon = input.coupon ?? null;
  let club = percentOff(originalPrice, pct);
  let off = 0;
  let applied = false;
  let skipped: PriceBreakdown['couponSkippedReason'];

  if (coupon) {
    if (input.allowStacking || club === 0) {
      off = couponAmount(originalPrice - club, coupon);
      applied = off > 0;
      if (!applied) skipped = 'no_effect';
    } else {
      const alone = couponAmount(originalPrice, coupon);
      if (alone > club) {
        club = 0;
        off = alone;
        applied = true;
      } else {
        skipped = alone === 0 ? 'no_effect' : 'stacking_disabled';
      }
    }
  }
  const totalDiscount = club + off;
  return {
    originalPrice,
    clubDiscount: club,
    couponDiscount: off,
    totalDiscount,
    finalPayable: originalPrice - totalDiscount,
    couponApplied: applied,
    ...(skipped ? { couponSkippedReason: skipped } : {}),
  };
}
