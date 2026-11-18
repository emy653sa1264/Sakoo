import { describe, expect, it } from 'vitest';
import { CouponBulkInput, CouponInput, CouponPatch, normalizeCouponCode } from './coupon';

const base = {
  campaignName: 'تخفیف پاییزه', code: 'AUTUMN-10', discountType: 'percentage', discountValue: 10,
  startAt: '2026-11-01T00:00:00.000Z', expiresAt: '2026-12-01T00:00:00.000Z',
};

describe('coupon schemas', () => {
  it('normalizes codes', () => expect(normalizeCouponCode(' ۱ab-۲c ')).toBe('1AB-2C'));
  it('accepts a valid coupon and applies defaults', () => {
    const r = CouponInput.parse({ ...base, code: ' autumn-۱۰ ' });
    expect(r).toMatchObject({ code: 'AUTUMN-10', perCustomerLimit: 1, eligibleCustomerIds: [], allowStacking: false });
  });
  it('rejects code length 3 and 25', () => {
    expect(CouponInput.safeParse({ ...base, code: 'ABC' }).success).toBe(false);
    expect(CouponInput.safeParse({ ...base, code: 'A'.repeat(25) }).success).toBe(false);
    expect(CouponInput.safeParse({ ...base, code: 'A'.repeat(24) }).success).toBe(true);
  });
  it('rejects bad characters', () => expect(CouponInput.safeParse({ ...base, code: 'AB_CD' }).success).toBe(false));
  it('rejects percentage 101 and fixed 0', () => {
    expect(CouponInput.safeParse({ ...base, discountValue: 101 }).success).toBe(false);
    expect(CouponInput.safeParse({ ...base, discountValue: 100 }).success).toBe(true);
    expect(CouponInput.safeParse({ ...base, discountType: 'fixed_amount', discountValue: 0 }).success).toBe(false);
    expect(CouponInput.safeParse({ ...base, discountType: 'fixed_amount', discountValue: 500000 }).success).toBe(true);
  });
  it('rejects expiresAt <= startAt', () => {
    expect(CouponInput.safeParse({ ...base, expiresAt: base.startAt }).success).toBe(false);
    expect(CouponInput.safeParse({ ...base, expiresAt: '2026-10-01T00:00:00.000Z' }).success).toBe(false);
  });
  it('bulk: count 501 rejected, 500 ok; prefix normalized and capped; customers ignored', () => {
    const { code: _c, ...b } = base;
    expect(CouponBulkInput.safeParse({ ...b, count: 501 }).success).toBe(false);
    expect(CouponBulkInput.safeParse({ ...b, count: 0 }).success).toBe(false);
    const ok = CouponBulkInput.parse({ ...b, count: 500, prefix: ' ab۱ ', eligibleCustomerIds: ['x'] });
    expect(ok.prefix).toBe('AB1');
    expect(ok.eligibleCustomerIds).toEqual([]);
    expect(CouponBulkInput.safeParse({ ...b, count: 5, prefix: 'ABCDEFGHI' }).success).toBe(false);
  });
  it('patch applies no defaults', () => {
    expect(CouponPatch.parse({ campaignName: 'جدید' })).toEqual({ campaignName: 'جدید' });
    expect(CouponPatch.safeParse({}).success).toBe(false);
  });
});
