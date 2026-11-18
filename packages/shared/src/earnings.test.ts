import { describe, expect, it } from 'vitest';
import { computeCommission, resolveCommissionPercent, CommissionOverrideInput, EarningsQuery, WalletEntryKind } from './index';

describe('computeCommission', () => {
  it('floors the commission and gives the owner the rest', () => {
    expect(computeCommission({ finalPayable: 105, originalPrice: 105, percent: 10, basis: 'final_price' })).toEqual({ commissionAmount: 10, ownerEarning: 95 });
    expect(computeCommission({ finalPayable: 9, originalPrice: 9, percent: 10, basis: 'final_price' })).toEqual({ commissionAmount: 0, ownerEarning: 9 });
  });
  it('handles 0% and 100%', () => {
    expect(computeCommission({ finalPayable: 300000, originalPrice: 300000, percent: 0, basis: 'final_price' })).toEqual({ commissionAmount: 0, ownerEarning: 300000 });
    expect(computeCommission({ finalPayable: 300000, originalPrice: 300000, percent: 100, basis: 'final_price' })).toEqual({ commissionAmount: 300000, ownerEarning: 0 });
  });
  it('never goes negative and caps the original-price basis at the final payable', () => {
    expect(computeCommission({ finalPayable: 100, originalPrice: 1000, percent: 50, basis: 'original_price' })).toEqual({ commissionAmount: 100, ownerEarning: 0 });
    expect(computeCommission({ finalPayable: 0, originalPrice: 0, percent: 10, basis: 'final_price' })).toEqual({ commissionAmount: 0, ownerEarning: 0 });
    expect(computeCommission({ finalPayable: 100, originalPrice: 100, percent: 150, basis: 'final_price' }).ownerEarning).toBe(0);
  });
});

describe('resolveCommissionPercent', () => {
  it('prefers the space override, then the owner override, then the platform', () => {
    expect(resolveCommissionPercent({ space: 5, owner: 8, platform: 10 })).toBe(5);
    expect(resolveCommissionPercent({ space: 0, owner: 8, platform: 10 })).toBe(0);
    expect(resolveCommissionPercent({ owner: 8, platform: 10 })).toBe(8);
    expect(resolveCommissionPercent({ platform: 10 })).toBe(10);
  });
});

describe('schemas', () => {
  it('validates override percent 0-100', () => {
    expect(CommissionOverrideInput.safeParse({ percent: 100 }).success).toBe(true);
    expect(CommissionOverrideInput.safeParse({ percent: -1 }).success).toBe(false);
    expect(CommissionOverrideInput.safeParse({ percent: 101 }).success).toBe(false);
    expect(CommissionOverrideInput.safeParse({ percent: 2.5 }).success).toBe(false);
  });
  it('parses the earnings query', () => {
    expect(EarningsQuery.parse({}).page).toBe(1);
    expect(EarningsQuery.safeParse({ from: '2026-13-40' }).success).toBe(false);
  });
  it('has the earning wallet kind', () => expect(WalletEntryKind.SpaceEarning).toBe('space_earning'));
});
