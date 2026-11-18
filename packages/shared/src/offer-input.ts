import { z } from 'zod';
import { normalizePersianText, toAsciiDigits } from './normalize';
import type { OfferStatus } from './spaces';

const hhmm = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'ساعت را به شکل HH:mm وارد کنید.');
const percent = z
  .number({ message: 'درصد تخفیف باید عدد باشد.' })
  .int('درصد تخفیف باید عدد صحیح باشد.')
  .min(1, 'درصد تخفیف حداقل ۱٪ است.')
  .max(90, 'درصد تخفیف حداکثر ۹۰٪ است.');
const expiresAt = z.string().datetime({ offset: true, message: 'زمان پایان پیشنهاد معتبر نیست.' });
const description = z.string().transform(normalizePersianText).pipe(z.string().max(300, 'توضیحات حداکثر ۳۰۰ نویسه است.'));

/** Strict on purpose: the original price is always computed on the server, never sent by the client. */
export const OfferInput = z
  .object({
    spaceId: z.string().min(1, 'فضا را انتخاب کنید.'),
    date: z.string().transform(toAsciiDigits).pipe(z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'تاریخ را به شکل YYYY-MM-DD وارد کنید.')),
    start: hhmm,
    units: z.number().int('تعداد ساعت باید عدد صحیح باشد.').min(1, 'حداقل ۱ ساعت.').max(4, 'حداکثر ۴ ساعت.').default(1),
    discountPercent: percent,
    expiresAt,
    description: description.optional(),
  })
  .strict();
export type OfferInput = z.infer<typeof OfferInput>;

export const OfferPatch = z
  .object({ discountPercent: percent, expiresAt, description })
  .partial()
  .strict()
  .refine((v) => Object.keys(v).length > 0, 'هیچ تغییری ارسال نشده است.');
export type OfferPatch = z.infer<typeof OfferPatch>;

export const OfferPublicQuery = z.object({
  sportId: z.string().optional(),
  cityId: z.string().optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(50).default(12),
});
export type OfferPublicQuery = z.infer<typeof OfferPublicQuery>;

export interface OfferDto {
  id: string;
  spaceId: string;
  spaceName: string;
  date: string;
  start: string;
  end: string;
  units: number;
  originalPrice: number;
  discountPercent: number;
  discountAmount: number;
  finalPrice: number;
  expiresAt: string;
  status: OfferStatus;
  description?: string;
  createdAt: string;
}

export interface OfferCard {
  id: string;
  spaceId: string;
  spaceName: string;
  clubName?: string;
  sportId: string;
  cityId: string;
  imageUrl?: string;
  date: string;
  start: string;
  end: string;
  originalPrice: number;
  discountPercent: number;
  finalPrice: number;
  expiresAt: string;
}
