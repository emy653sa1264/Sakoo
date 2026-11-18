import { z } from 'zod';

export const SpaceStatus = { Pending: 'pending', Approved: 'approved', Rejected: 'rejected', Published: 'published', Inactive: 'inactive' } as const;
export type SpaceStatus = (typeof SpaceStatus)[keyof typeof SpaceStatus];

export const PricingType = { Hourly: 'hourly', Session: 'session' } as const;
export type PricingType = (typeof PricingType)[keyof typeof PricingType];

export const BookingStatus = { Pending: 'pending', Confirmed: 'confirmed', Rejected: 'rejected', Cancelled: 'cancelled', Completed: 'completed' } as const;
export type BookingStatus = (typeof BookingStatus)[keyof typeof BookingStatus];

export const BookingPaymentStatus = { Unpaid: 'unpaid', Paid: 'paid', Refunded: 'refunded', Failed: 'failed' } as const;
export type BookingPaymentStatus = (typeof BookingPaymentStatus)[keyof typeof BookingPaymentStatus];

export const OfferStatus = { Active: 'active', Paused: 'paused', Expired: 'expired', Booked: 'booked' } as const;
export type OfferStatus = (typeof OfferStatus)[keyof typeof OfferStatus];

export const CouponStatus = { Active: 'active', Paused: 'paused', Expired: 'expired' } as const;
export type CouponStatus = (typeof CouponStatus)[keyof typeof CouponStatus];

export const CouponDiscountType = { Percentage: 'percentage', FixedAmount: 'fixed_amount' } as const;
export type CouponDiscountType = (typeof CouponDiscountType)[keyof typeof CouponDiscountType];

export const CommissionBasis = { OriginalPrice: 'original_price', FinalPrice: 'final_price' } as const;
export type CommissionBasis = (typeof CommissionBasis)[keyof typeof CommissionBasis];

export interface SpacesSettings {
  /** Whole percent SEKO keeps of each booking. */
  commissionPercent: number;
  commissionBasis: CommissionBasis;
  allowCouponStacking: boolean;
  /** Minutes an unpaid booking holds its slot. */
  holdMinutes: number;
  /** Hours before start up to which cancellation is free. */
  freeCancelHours: number;
  ownerConfirmation: boolean;
}

export const DEFAULT_SPACES_SETTINGS: SpacesSettings = {
  commissionPercent: 10,
  commissionBasis: 'final_price',
  allowCouponStacking: false,
  holdMinutes: 15,
  freeCancelHours: 24,
  ownerConfirmation: false,
};

export const SpacesSettingsPatch = z
  .object({
    commissionPercent: z.number().int('کارمزد باید عدد صحیح باشد.').min(0, 'کارمزد نمی‌تواند منفی باشد.').max(50, 'کارمزد حداکثر ۵۰٪ است.'),
    commissionBasis: z.enum(['original_price', 'final_price'], { message: 'مبنای کارمزد معتبر نیست.' }),
    allowCouponStacking: z.boolean(),
    holdMinutes: z.number().int('مدت نگه‌داشتن باید عدد صحیح باشد.').min(5, 'مدت نگه‌داشتن حداقل ۵ دقیقه است.').max(120, 'مدت نگه‌داشتن حداکثر ۱۲۰ دقیقه است.'),
    freeCancelHours: z.number().int('مهلت لغو باید عدد صحیح باشد.').min(0, 'مهلت لغو نمی‌تواند منفی باشد.').max(720, 'مهلت لغو حداکثر ۷۲۰ ساعت است.'),
    ownerConfirmation: z.boolean(),
  })
  .partial()
  .strict();
export type SpacesSettingsPatch = z.infer<typeof SpacesSettingsPatch>;
