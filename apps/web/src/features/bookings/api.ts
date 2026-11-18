import type { AvailabilityDto, BookingCreateInput, BookingDto, BookingQuoteDto, BookingStatus, CouponResolveResult } from '@seko/shared';
import { Ban, Check, CheckCheck, Clock3, CreditCard, X, type LucideIcon } from 'lucide-react';
import { api } from '@/lib/api';
import { faDate, faNum } from '@/lib/format';
import type { StatusTone } from '@/components/common/StatusBadge';

export type { AvailabilityDto, BookingDto };

export interface BookingPage {
  items: BookingDto[];
  total: number;
  page: number;
  pageSize: number;
}
export type BookingTab = 'upcoming' | 'past' | 'cancelled';
export type PayWith = 'wallet' | 'gateway';
export type CreatedBooking = BookingDto | { booking: BookingDto; redirectUrl: string };

export const bookingKeys = {
  availability: (spaceId: string, date: string) => ['bookings', 'availability', spaceId, date] as const,
  mine: (tab: BookingTab) => ['bookings', 'mine', tab] as const,
  owner: (status?: string) => ['bookings', 'owner', status ?? 'all'] as const,
  admin: (status?: string, q?: string) => ['bookings', 'admin', status ?? 'all', q ?? ''] as const,
  quote: (spaceId: string, date: string, start: string, units: number, couponCode = '') => ['bookings', 'quote', spaceId, date, start, units, couponCode] as const,
  all: ['bookings'] as const,
};

/** Today's Tehran calendar date (`YYYY-MM-DD`). */
export const tehranToday = () => new Date(Date.now() + 3.5 * 3_600_000).toISOString().slice(0, 10);
export const shiftIso = (iso: string, days: number) => new Date(Date.parse(`${iso}T12:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);
/** Jalali long date of a `YYYY-MM-DD` Tehran day. */
export const faIsoDate = (iso: string) => faDate(`${iso}T12:00:00Z`);
export const faRange = (start: string, end: string) => `${faNum(start)} – ${faNum(end)}`;
export const MAX_UNITS = 4;

export const fetchAvailability = (spaceId: string, date: string) =>
  api<AvailabilityDto[]>(`/spaces/${encodeURIComponent(spaceId)}/availability`, { query: { from: date, days: 1 } });
export const fetchQuote = (body: { spaceId: string; date: string; start: string; units: number; couponCode?: string }) =>
  api<BookingQuoteDto>('/bookings/quote', { method: 'POST', body });
export const checkCoupon = (body: { code: string; spaceId: string; originalPrice: number }) =>
  api<CouponResolveResult>('/coupons/check', { method: 'POST', body });
export const createBooking = (body: BookingCreateInput) => api<CreatedBooking>('/bookings', { method: 'POST', body });
export const payBooking = (id: string, payWith: PayWith) => api<CreatedBooking>(`/bookings/${encodeURIComponent(id)}/pay`, { method: 'POST', body: { payWith } });
export const cancelBooking = (id: string, reason?: string) => api<BookingDto>(`/bookings/${encodeURIComponent(id)}/cancel`, { method: 'POST', body: { reason } });
export const fetchMyBookings = (tab: BookingTab) => api<BookingPage>('/bookings/mine', { query: { tab, pageSize: 50 } });

export const fetchOwnerBookings = (status?: BookingStatus) => api<BookingPage>('/bookings/owner', { query: { status, pageSize: 50 } });
export const confirmBooking = (id: string) => api<BookingDto>(`/bookings/owner/${encodeURIComponent(id)}/confirm`, { method: 'POST' });
export const rejectBooking = (id: string, reason: string) => api<BookingDto>(`/bookings/owner/${encodeURIComponent(id)}/reject`, { method: 'POST', body: { reason } });

export const fetchAdminBookings = (status?: BookingStatus, q?: string) => api<BookingPage>('/admin/bookings', { query: { status, q: q || undefined, pageSize: 50 } });
export const adminCancelBooking = (id: string, reason?: string) => api<BookingDto>(`/admin/bookings/${encodeURIComponent(id)}/cancel`, { method: 'POST', body: { reason } });

/** Status pill content (design 02 / 10): pending splits into «در انتظار پرداخت» and «در انتظار تأیید مالک». */
export function bookingMeta(b: Pick<BookingDto, 'status' | 'paymentStatus'>): { label: string; icon: LucideIcon; tone: StatusTone } {
  if (b.status === 'pending') {
    return b.paymentStatus === 'unpaid' ? { label: 'در انتظار پرداخت', icon: CreditCard, tone: 'warning' } : { label: 'در انتظار تأیید مالک', icon: Clock3, tone: 'warning' };
  }
  const m: Record<Exclude<BookingStatus, 'pending'>, { label: string; icon: LucideIcon; tone: StatusTone }> = {
    confirmed: { label: 'تأییدشده', icon: Check, tone: 'success' },
    completed: { label: 'انجام‌شده', icon: CheckCheck, tone: 'neutral' },
    cancelled: { label: 'لغوشده', icon: Ban, tone: 'danger' },
    rejected: { label: 'ردشده', icon: X, tone: 'danger' },
  };
  return m[b.status];
}

export const PAYMENT_LABEL = { unpaid: 'پرداخت‌نشده', paid: 'پرداخت‌شده', refunded: 'بازپرداخت‌شده', failed: 'ناموفق' } as const;
