import { z } from 'zod';
import { normalizePersianText, toAsciiDigits } from './normalize';
import type { BookingPaymentStatus, BookingStatus } from './spaces';

export const MAX_BOOKING_UNITS = 4;
export const BOOKING_HORIZON_DAYS = 60;
export const BOOKING_LEAD_MINUTES = 30;

export const BookingCreateInput = z.object({
  spaceId: z.string().min(1, 'فضا را انتخاب کنید.'),
  date: z.string().transform(toAsciiDigits).pipe(z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'تاریخ را به شکل YYYY-MM-DD وارد کنید.').refine((s) => {
    const t = Date.parse(`${s}T00:00:00Z`);
    return !Number.isNaN(t) && new Date(t).toISOString().slice(0, 10) === s;
  }, 'تاریخ معتبر نیست.')),
  start: z.string().transform(toAsciiDigits).pipe(z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'ساعت را به شکل HH:mm وارد کنید.')),
  units: z.number().int('تعداد ساعت باید عدد صحیح باشد.').min(1, 'حداقل یک ساعت.').max(MAX_BOOKING_UNITS, 'حداکثر ۴ ساعت پیوسته.').default(1),
  payWith: z.enum(['wallet', 'gateway'], { message: 'روش پرداخت معتبر نیست.' }),
  couponCode: z.string().trim().max(40, 'کد تخفیف حداکثر ۴۰ نویسه است.').optional(),
});
export type BookingCreateInput = z.infer<typeof BookingCreateInput>;

export const BookingPayInput = z.object({ payWith: z.enum(['wallet', 'gateway'], { message: 'روش پرداخت معتبر نیست.' }) });
export const BookingCancelInput = z.object({
  reason: z.string().transform(normalizePersianText).pipe(z.string().max(200, 'دلیل حداکثر ۲۰۰ نویسه است.')).optional(),
});
export type BookingCancelInput = z.infer<typeof BookingCancelInput>;
export const BookingRejectInput = z.object({ reason: z.string().transform(normalizePersianText).pipe(z.string().min(3, 'دلیل رد باید بین ۳ تا ۲۰۰ نویسه باشد.').max(200, 'دلیل رد باید بین ۳ تا ۲۰۰ نویسه باشد.')) });

export interface BookingPrice {
  originalPrice: number;
  clubDiscount: number;
  couponDiscount: number;
  totalDiscount: number;
  finalPayable: number;
  /** Set by the pricing engine (Phase 3); absent on bookings created before it. */
  couponApplied?: boolean;
  couponSkippedReason?: 'stacking_disabled' | 'no_effect';
}

/** `POST /bookings/quote`: the server prices a slot; the client never sends a price. */
export const BookingQuoteInput = z.object({
  spaceId: z.string().min(1, 'فضا را انتخاب کنید.'),
  date: BookingCreateInput.shape.date,
  start: BookingCreateInput.shape.start,
  units: BookingCreateInput.shape.units,
  couponCode: z.string().trim().max(40, 'کد تخفیف حداکثر ۴۰ نویسه است.').optional(),
});
export type BookingQuoteInput = z.infer<typeof BookingQuoteInput>;
export interface BookingQuoteDto {
  breakdown: BookingPrice;
  offerId?: string;
  couponId?: string;
}

export interface BookingDto {
  id: string;
  spaceId: string;
  spaceName: string;
  clubName?: string;
  customerId: string;
  customerName: string;
  date: string;
  start: string;
  end: string;
  durationMinutes: number;
  price: BookingPrice;
  status: BookingStatus;
  paymentStatus: BookingPaymentStatus;
  holdExpiresAt?: string;
  refundAmount?: number;
  rejectionReason?: string;
  createdAt: string;
}

export interface AvailabilitySlot {
  start: string;
  end: string;
  price: number;
  state: 'free' | 'booked' | 'past';
  /** An active discount offer on exactly this slot (single-unit offers). */
  offer?: { percent: number; finalPrice: number };
}
export interface AvailabilityDto {
  date: string;
  slots: AvailabilitySlot[];
}

/** Unique reservation key of one slot. */
export const slotKey = (spaceId: string, date: string, start: string) => `${spaceId}|${date}|${start}`;
