import { z } from 'zod';
import { BookingStatus } from './spaces';

export const ANALYTICS_MAX_DAYS = 731;
/** Rows of the booking detail sheet in the Excel export; larger result sets are truncated (header says so). */
export const EXPORT_ROW_CAP = 5000;

const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'تاریخ معتبر نیست.');
const id = z.string().trim().min(1).max(64);

/** Filters shared by both reports and their exports. Dates are Tehran calendar days (inclusive). */
export const AnalyticsQuery = z.object({
  from: day.optional(),
  to: day.optional(),
  sportId: id.optional(),
  cityId: id.optional(),
  spaceId: id.optional(),
  ownerId: id.optional(),
  status: z.enum(Object.values(BookingStatus) as [string, ...string[]], { message: 'وضعیت رزرو معتبر نیست.' }).optional(),
  granularity: z.enum(['day', 'month'], { message: 'بازه معتبر نیست.' }).optional(),
});
export type AnalyticsQuery = z.infer<typeof AnalyticsQuery>;

export interface AnalyticsRange {
  from: string;
  to: string;
  granularity: 'day' | 'month';
}

export interface FinancialSeriesPoint {
  key: string;
  label: string;
  bookings: number;
  gross: number;
  refunds: number;
  commission: number;
}

export interface FinancialAnalyticsDto {
  range: AnalyticsRange;
  kpis: {
    bookings: number;
    /** Sum of the final payable of bookings paid in the range (refunded ones included). */
    grossRevenue: number;
    refunds: number;
    /** gross - refunds: money the platform kept from customers. */
    netRevenue: number;
    /** Commission of paid bookings that were not refunded. */
    platformCommission: number;
    ownerPayoutsSettled: number;
    ownerPayoutsPending: number;
    clubDiscount: number;
    couponDiscount: number;
    discountCost: number;
    /** platformCommission - couponDiscount (coupons are counted as platform marketing cost). */
    netPlatformRevenue: number;
  };
  series: FinancialSeriesPoint[];
  topSpaces: { spaceId: string; name: string; ownerName: string; bookings: number; gross: number; commission: number }[];
  topOwners: { ownerId: string; name: string; bookings: number; gross: number; commission: number; ownerAmount: number }[];
}

export interface CouponPerformanceRow {
  couponId: string;
  code: string;
  campaignName: string;
  status: string;
  redemptions: number;
  discount: number;
  revenueImpact: number;
  usedCount: number;
  usageLimit: number | null;
  /** usedCount / usageLimit, null when the coupon has no total limit. */
  usageRate: number | null;
}

export interface NamedCount {
  id: string;
  name: string;
  bookings: number;
  revenue: number;
}

export interface MarketingAnalyticsDto {
  range: AnalyticsRange;
  coupons: {
    redemptions: number;
    discount: number;
    revenueImpact: number;
    /** Paid bookings whose stored breakdown carries a coupon discount (works without redemption rows). */
    bookingsWithCoupon: number;
    bookingsCouponDiscount: number;
    items: CouponPerformanceRow[];
  };
  offers: {
    published: number;
    booked: number;
    bookedRate: number;
    byStatus: Record<string, number>;
    bookings: number;
    discountGiven: number;
    revenue: number;
  };
  conversion: { holds: number; paid: number; rate: number; unpaid: number };
  customers: { newCustomers: number; repeatCustomers: number; newBookings: number; repeatBookings: number };
  bySport: NamedCount[];
  byCity: NamedCount[];
  byHour: { hour: number; bookings: number; revenue: number }[];
}

export const ANALYTICS_BOOKING_STATUS_LABEL: Record<string, string> = {
  pending: 'در انتظار تأیید',
  confirmed: 'تأییدشده',
  completed: 'انجام‌شده',
  cancelled: 'لغوشده',
  rejected: 'ردشده',
};
