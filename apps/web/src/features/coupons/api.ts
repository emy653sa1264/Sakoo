import type { CouponBulkInput, CouponDto, CouponInput, CouponPatch, CouponStatus } from '@seko/shared';
import { api } from '@/lib/api';

export type { CouponDto };

export interface CouponPage {
  items: CouponDto[];
  total: number;
  page: number;
  pageSize: number;
}
export interface BulkResult {
  batchId: string;
  count: number;
  codes: string[];
}

export const couponKeys = {
  all: ['coupons'] as const,
  list: (status?: string, q?: string) => ['coupons', 'list', status ?? 'all', q ?? ''] as const,
};

export const STATUS_LABEL: Record<CouponStatus, string> = { active: 'فعال', paused: 'متوقف', expired: 'منقضی' };

/** Raw form payloads: dates are ISO strings, customers are mobiles or ids (the server resolves them). */
export type CouponFormBody = Omit<CouponInput, 'code'> & { code: string };

export const fetchCoupons = (status?: CouponStatus, q?: string, page = 1) =>
  api<CouponPage>('/admin/coupons', { query: { status, q: q || undefined, page, pageSize: 50 } });
export const createCoupon = (body: unknown) => api<CouponDto>('/admin/coupons', { method: 'POST', body: body as CouponInput });
export const bulkCreateCoupons = (body: unknown) => api<BulkResult>('/admin/coupons/bulk', { method: 'POST', body: body as CouponBulkInput });
export const updateCoupon = (id: string, body: unknown) => api<CouponDto>(`/admin/coupons/${encodeURIComponent(id)}`, { method: 'PATCH', body: body as CouponPatch });
export const pauseCoupon = (id: string) => api<CouponDto>(`/admin/coupons/${encodeURIComponent(id)}/pause`, { method: 'POST' });
export const activateCoupon = (id: string) => api<CouponDto>(`/admin/coupons/${encodeURIComponent(id)}/activate`, { method: 'POST' });
export const generateCouponCode = () => api<{ code: string }>('/admin/coupons/generate-code');

/** A row is dimmed when it can no longer be redeemed. */
export const isSpent = (c: CouponDto, now = new Date()) =>
  c.status === 'expired' || new Date(c.expiresAt) <= now || (c.totalUsageLimit != null && c.usedCount >= c.totalUsageLimit);
