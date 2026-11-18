import { describe, expect, it } from 'vitest';
import { computePrice, offerFinalPrice } from './pricing';

describe('computePrice', () => {
  it('club offer alone', () => {
    expect(computePrice({ originalPrice: 300000, clubOfferPercent: 30, allowStacking: false })).toMatchObject({
      clubDiscount: 90000, couponDiscount: 0, totalDiscount: 90000, finalPayable: 210000, couponApplied: false,
    });
  });
  it('percentage coupon capped by maxDiscount', () => {
    const r = computePrice({ originalPrice: 300000, coupon: { type: 'percentage', value: 20, maxDiscount: 50000 }, allowStacking: false });
    expect(r).toMatchObject({ couponDiscount: 50000, finalPayable: 250000, couponApplied: true });
  });
  it('stacking off: club wins over smaller coupon', () => {
    const r = computePrice({ originalPrice: 300000, clubOfferPercent: 30, coupon: { type: 'percentage', value: 20, maxDiscount: 50000 }, allowStacking: false });
    expect(r).toMatchObject({ clubDiscount: 90000, couponDiscount: 0, finalPayable: 210000, couponApplied: false, couponSkippedReason: 'stacking_disabled' });
  });
  it('stacking off: bigger coupon wins and club is dropped', () => {
    const r = computePrice({ originalPrice: 300000, clubOfferPercent: 30, coupon: { type: 'fixed_amount', value: 100000 }, allowStacking: false });
    expect(r).toMatchObject({ clubDiscount: 0, couponDiscount: 100000, totalDiscount: 100000, finalPayable: 200000, couponApplied: true });
  });
  it('stacking off: tie goes to the club offer', () => {
    const r = computePrice({ originalPrice: 300000, clubOfferPercent: 30, coupon: { type: 'fixed_amount', value: 90000 }, allowStacking: false });
    expect(r).toMatchObject({ clubDiscount: 90000, couponDiscount: 0, couponSkippedReason: 'stacking_disabled' });
  });
  it('stacking on: coupon applies to the already discounted price', () => {
    const r = computePrice({ originalPrice: 300000, clubOfferPercent: 30, coupon: { type: 'percentage', value: 20 }, allowStacking: true });
    expect(r).toMatchObject({ clubDiscount: 90000, couponDiscount: 42000, totalDiscount: 132000, finalPayable: 168000, couponApplied: true });
  });
  it('fixed coupon larger than price gives 0, never negative', () => {
    const r = computePrice({ originalPrice: 300000, coupon: { type: 'fixed_amount', value: 500000 }, allowStacking: false });
    expect(r).toMatchObject({ couponDiscount: 300000, finalPayable: 0 });
  });
  it('fixed coupon beyond the discounted price is clamped when stacking', () => {
    const r = computePrice({ originalPrice: 300000, clubOfferPercent: 30, coupon: { type: 'fixed_amount', value: 500000 }, allowStacking: true });
    expect(r).toMatchObject({ couponDiscount: 210000, totalDiscount: 300000, finalPayable: 0 });
  });
  it('floors odd prices', () => {
    expect(computePrice({ originalPrice: 333333, clubOfferPercent: 30, allowStacking: false }).clubDiscount).toBe(99999);
    expect(offerFinalPrice(333333, 30)).toBe(233334);
  });
  it('zero-effect coupon is reported', () => {
    const r = computePrice({ originalPrice: 1000, coupon: { type: 'percentage', value: 0 }, allowStacking: true });
    expect(r).toMatchObject({ couponApplied: false, couponSkippedReason: 'no_effect' });
  });
  it('rejects negative / NaN / fractional input', () => {
    expect(() => computePrice({ originalPrice: -1, allowStacking: false })).toThrow();
    expect(() => computePrice({ originalPrice: NaN, allowStacking: false })).toThrow();
    expect(() => computePrice({ originalPrice: 1000.5, allowStacking: false })).toThrow();
    expect(() => computePrice({ originalPrice: 1000, clubOfferPercent: -5, allowStacking: false })).toThrow();
    expect(() => computePrice({ originalPrice: 1000, coupon: { type: 'fixed_amount', value: -1 }, allowStacking: false })).toThrow();
    expect(() => offerFinalPrice(1000, NaN)).toThrow();
  });
  it('does not mutate its input', () => {
    const input = Object.freeze({ originalPrice: 1000, clubOfferPercent: 10, coupon: Object.freeze({ type: 'percentage' as const, value: 5 }), allowStacking: true });
    expect(() => computePrice(input)).not.toThrow();
  });
});
