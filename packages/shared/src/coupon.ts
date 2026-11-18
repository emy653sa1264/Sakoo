import { z } from 'zod';
import { normalizePersianText, toAsciiDigits } from './normalize';
import { CouponDiscountType, type CouponStatus } from './spaces';

/** Trim, Persian/Arabic digits to ASCII, uppercase, inner whitespace removed. */
export function normalizeCouponCode(raw: string): string {
  return toAsciiDigits(raw).replace(/\s+/g, '').toUpperCase();
}

export const COUPON_BULK_MAX = 500;
export const COUPON_PREFIX_MAX = 8;
export const COUPON_CODE_RE = /^[A-Z0-9-]{4,24}$/;
export const COUPON_SERVICES = ['space_booking'] as const;
export type CouponService = (typeof COUPON_SERVICES)[number];

const date = z.string().refine((s) => !Number.isNaN(Date.parse(s)), 'تاریخ معتبر نیست.');
const money = (msg: string) => z.number({ message: msg }).int(msg).min(1, msg);

export const CouponCode = z
  .string()
  .transform(normalizeCouponCode)
  .pipe(z.string().regex(COUPON_CODE_RE, 'کد کوپن باید ۴ تا ۲۴ نویسه از حروف انگلیسی، رقم و خط تیره باشد.'));

const baseFields = {
  campaignName: z.string().transform(normalizePersianText).pipe(z.string().min(2, 'نام کمپین باید بین ۲ تا ۸۰ نویسه باشد.').max(80, 'نام کمپین باید بین ۲ تا ۸۰ نویسه باشد.')),
  discountType: z.enum([CouponDiscountType.Percentage, CouponDiscountType.FixedAmount], { message: 'نوع تخفیف معتبر نیست.' }),
  discountValue: money('مقدار تخفیف باید عدد صحیح و حداقل ۱ باشد.'),
  minimumBookingAmount: money('حداقل مبلغ رزرو معتبر نیست.').nullish(),
  maximumDiscountAmount: money('سقف تخفیف معتبر نیست.').nullish(),
  startAt: date,
  expiresAt: date,
  totalUsageLimit: z.number().int('سقف استفاده باید عدد صحیح باشد.').min(1, 'سقف استفاده حداقل ۱ است.').nullish(),
  perCustomerLimit: z.number().int('سقف هر مشتری باید عدد صحیح باشد.').min(1, 'سقف هر مشتری حداقل ۱ است.'),
  applicableServices: z.array(z.enum(COUPON_SERVICES)),
  applicableSportIds: z.array(z.string().min(1)),
  applicableSpaceIds: z.array(z.string().min(1)),
  /** User ids or mobile numbers; empty = public. */
  eligibleCustomerIds: z.array(z.string().min(1)),
  allowStacking: z.boolean(),
};

/** Create-time fields: the same shape with defaults (a PATCH must not get defaults applied). */
const couponFields = {
  ...baseFields,
  perCustomerLimit: baseFields.perCustomerLimit.default(1),
  applicableServices: baseFields.applicableServices.default([]),
  applicableSportIds: baseFields.applicableSportIds.default([]),
  applicableSpaceIds: baseFields.applicableSpaceIds.default([]),
  eligibleCustomerIds: baseFields.eligibleCustomerIds.default([]),
  allowStacking: baseFields.allowStacking.default(false),
};

type Fields = z.infer<z.ZodObject<typeof couponFields>>;
const crossChecks = (v: Partial<Fields>, ctx: z.RefinementCtx) => {
  if (v.discountType === CouponDiscountType.Percentage && v.discountValue !== undefined && v.discountValue > 100)
    ctx.addIssue({ code: 'custom', message: 'درصد تخفیف نمی‌تواند بیشتر از ۱۰۰ باشد.', path: ['discountValue'] });
  if (v.startAt && v.expiresAt && Date.parse(v.expiresAt) <= Date.parse(v.startAt))
    ctx.addIssue({ code: 'custom', message: 'تاریخ انقضا باید بعد از تاریخ شروع باشد.', path: ['expiresAt'] });
};

export const CouponInput = z.object({ code: CouponCode, ...couponFields }).superRefine(crossChecks);
export type CouponInput = z.infer<typeof CouponInput>;

export const CouponPatch = z
  .object(baseFields)
  .partial()
  .refine((v) => Object.keys(v).length > 0, 'هیچ تغییری ارسال نشده است.')
  .superRefine(crossChecks);
export type CouponPatch = z.infer<typeof CouponPatch>;

export const CouponBulkInput = z
  .object({
    ...couponFields,
    count: z.number().int('تعداد باید عدد صحیح باشد.').min(1, 'تعداد حداقل ۱ است.').max(COUPON_BULK_MAX, `حداکثر ${COUPON_BULK_MAX} کد در هر بار قابل ساخت است.`),
    prefix: z
      .string()
      .transform((s) => normalizeCouponCode(s).replace(/[^A-Z0-9-]/g, ''))
      .pipe(z.string().max(COUPON_PREFIX_MAX, `پیشوند حداکثر ${COUPON_PREFIX_MAX} نویسه است.`))
      .optional(),
  })
  .superRefine(crossChecks)
  .transform((v) => ({ ...v, eligibleCustomerIds: [] as string[] }));
export type CouponBulkInput = z.infer<typeof CouponBulkInput>;

export interface CouponDto {
  id: string;
  code: string;
  campaignName: string;
  discountType: CouponDiscountType;
  discountValue: number;
  minimumBookingAmount: number | null;
  maximumDiscountAmount: number | null;
  startAt: string;
  expiresAt: string;
  totalUsageLimit: number | null;
  perCustomerLimit: number;
  applicableServices: CouponService[];
  applicableSportIds: string[];
  applicableSpaceIds: string[];
  eligibleCustomerIds: string[];
  allowStacking: boolean;
  status: CouponStatus;
  usedCount: number;
  createdAt: string;
}

export type CouponRejectReason =
  | 'not_found' | 'inactive' | 'not_started' | 'expired' | 'not_eligible'
  | 'usage_limit' | 'customer_limit' | 'min_amount' | 'not_applicable';

export type CouponResolveResult =
  | { ok: true; couponId: string; discountType: CouponDiscountType; discountValue: number; maximumDiscountAmount: number | null }
  | { ok: false; reason: CouponRejectReason; message: string };

export const CouponCheckInput = z.object({
  code: z.string().min(1, 'کد کوپن را وارد کنید.').max(64, 'کد کوپن معتبر نیست.'),
  spaceId: z.string().min(1, 'فضا نامعتبر است.'),
  originalPrice: z.number().int().min(0),
});
