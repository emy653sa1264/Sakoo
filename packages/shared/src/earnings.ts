import { z } from 'zod';
import { percentOf } from './revenue';
import type { CommissionBasis } from './spaces';

/** Commission = floor(basis x percent / 100), capped at the final payable; the owner earns the rest (never negative). */
export function computeCommission(i: { finalPayable: number; originalPrice: number; percent: number; basis: CommissionBasis }) {
  const final = Math.max(0, Math.trunc(i.finalPayable));
  const base = i.basis === 'original_price' ? Math.max(0, Math.trunc(i.originalPrice)) : final;
  const pct = Math.min(100, Math.max(0, i.percent));
  const commissionAmount = Math.min(final, percentOf(base, pct));
  return { commissionAmount, ownerEarning: final - commissionAmount };
}

/** Space override > owner (club / coach) override > platform setting. */
export function resolveCommissionPercent(i: { space?: number | null; owner?: number | null; platform: number }): number {
  if (typeof i.space === 'number') return i.space;
  if (typeof i.owner === 'number') return i.owner;
  return i.platform;
}

export const CommissionOverrideScope = { Space: 'space', Owner: 'owner' } as const;
export type CommissionOverrideScope = (typeof CommissionOverrideScope)[keyof typeof CommissionOverrideScope];

export const CommissionOverrideInput = z
  .object({ percent: z.number().int('کارمزد باید عدد صحیح باشد.').min(0, 'کارمزد نمی‌تواند منفی باشد.').max(100, 'کارمزد حداکثر ۱۰۰٪ است.') })
  .strict();
export type CommissionOverrideInput = z.infer<typeof CommissionOverrideInput>;

export const CommissionPlatformInput = z
  .object({
    percent: z.number().int('کارمزد باید عدد صحیح باشد.').min(0, 'کارمزد نمی‌تواند منفی باشد.').max(50, 'کارمزد حداکثر ۵۰٪ است.'),
    basis: z.enum(['original_price', 'final_price'], { message: 'مبنای کارمزد معتبر نیست.' }),
  })
  .partial()
  .strict();
export type CommissionPlatformInput = z.infer<typeof CommissionPlatformInput>;

const isoDay = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'تاریخ معتبر نیست.').refine((s) => {
  const d = new Date(`${s}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
}, 'تاریخ معتبر نیست.');

/** Date range (Gregorian YYYY-MM-DD, Asia/Tehran days) plus paging. */
export const EarningsQuery = z.object({
  from: isoDay.optional(),
  to: isoDay.optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
});
export type EarningsQuery = z.infer<typeof EarningsQuery>;

export type EarningStatus = 'pending' | 'settled' | 'void';

export interface EarningDto {
  id: string;
  bookingId: string;
  spaceId: string;
  spaceName: string;
  date: string;
  start: string;
  gross: number;
  commissionPercent: number;
  commissionAmount: number;
  ownerAmount: number;
  status: EarningStatus;
  paidAt: string;
  settledAt?: string;
}
export interface EarningsSummary {
  gross: number;
  /** Commission SEKO keeps on non-void bookings. */
  commissionPaid: number;
  /** Owner amounts waiting for the session to end. */
  pending: number;
  /** Owner amounts already credited to the wallet. */
  settled: number;
  bookings: number;
}
export interface MyEarningsDto {
  summary: EarningsSummary;
  items: EarningDto[];
  total: number;
  page: number;
  pageSize: number;
}
export interface EarningsOverviewDto {
  from?: string;
  to?: string;
  gross: number;
  commission: number;
  commissionSettled: number;
  ownerPayouts: number;
  ownerPending: number;
  bookings: number;
  voided: number;
  byOwner: { ownerId: string; ownerName: string; bookings: number; gross: number; commission: number; ownerAmount: number }[];
}
export interface CommissionOverrideDto {
  scope: CommissionOverrideScope;
  targetId: string;
  targetName: string;
  percent: number;
  updatedAt: string;
}
export interface CommissionSettingsDto {
  percent: number;
  basis: CommissionBasis;
  overrides: CommissionOverrideDto[];
}
export interface CommissionHistoryItem {
  id: string;
  actorId: string | null;
  action: string;
  changes: Record<string, { before: unknown; after: unknown }>;
  createdAt: string;
}
