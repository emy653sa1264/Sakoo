import { z } from 'zod';
import { normalizePersianText } from './normalize';
import { PricingType, type SpaceStatus } from './spaces';

const text = (min: number, max: number, msg: string) => z.string().transform(normalizePersianText).pipe(z.string().min(min, msg).max(max, msg));
const hhmm = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'ساعت را به شکل HH:mm وارد کنید.');
const minutes = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3));

/** day: 0 = Saturday … 6 = Friday. */
export const WeeklyWindow = z
  .object({ day: z.number().int().min(0, 'روز هفته معتبر نیست.').max(6, 'روز هفته معتبر نیست.'), start: hhmm, end: hhmm })
  .refine((w) => minutes(w.end) > minutes(w.start), { message: 'ساعت پایان باید بعد از ساعت شروع باشد.', path: ['end'] });
export type WeeklyWindow = z.infer<typeof WeeklyWindow>;

const spaceFields = {
  name: text(2, 80, 'نام فضا باید بین ۲ تا ۸۰ نویسه باشد.'),
  sportId: z.string().min(1, 'رشته را انتخاب کنید.'),
  description: text(0, 2000, 'توضیحات حداکثر ۲۰۰۰ نویسه است.').optional(),
  address: text(3, 200, 'نشانی باید بین ۳ تا ۲۰۰ نویسه باشد.'),
  provinceId: z.string().min(1, 'استان را انتخاب کنید.'),
  cityId: z.string().min(1, 'شهر را انتخاب کنید.'),
  location: z.object({ lat: z.number().min(-90).max(90), lng: z.number().min(-180).max(180) }).optional(),
  imageFileIds: z.array(z.string().min(1)).min(1, 'حداقل یک تصویر لازم است.').max(10, 'حداکثر ۱۰ تصویر مجاز است.'),
  equipment: z.array(text(1, 40, 'هر تجهیزات حداکثر ۴۰ نویسه است.')).max(30, 'حداکثر ۳۰ مورد تجهیزات مجاز است.'),
  capacity: z.number().int('ظرفیت باید عدد صحیح باشد.').min(1, 'ظرفیت حداقل ۱ نفر است.'),
  pricingType: z.enum([PricingType.Hourly, PricingType.Session], { message: 'نوع قیمت‌گذاری معتبر نیست.' }),
  basePrice: z.number().int('قیمت باید عدد صحیح (تومان) باشد.').min(1000, 'قیمت پایه حداقل ۱٬۰۰۰ تومان است.'),
  schedule: z.array(WeeklyWindow).min(1, 'حداقل یک بازه زمانی لازم است.'),
};

const noOverlap = (schedule: WeeklyWindow[]) => {
  const sorted = [...schedule].sort((a, b) => a.day - b.day || minutes(a.start) - minutes(b.start));
  return sorted.every((w, i) => i === 0 || sorted[i - 1]!.day !== w.day || minutes(sorted[i - 1]!.end) <= minutes(w.start));
};
const OVERLAP = { message: 'بازه‌های زمانی یک روز نباید هم‌پوشانی داشته باشند.', path: ['schedule'] };

export const SpaceInput = z.object(spaceFields).refine((v) => noOverlap(v.schedule), OVERLAP);
export type SpaceInput = z.infer<typeof SpaceInput>;
export const SpacePatch = z
  .object(spaceFields)
  .partial()
  .refine((v) => Object.keys(v).length > 0, 'هیچ تغییری ارسال نشده است.')
  .refine((v) => !v.schedule || noOverlap(v.schedule), OVERLAP);
export type SpacePatch = z.infer<typeof SpacePatch>;

export const SpaceRejectInput = z.object({ reason: text(3, 500, 'دلیل رد باید بین ۳ تا ۵۰۰ نویسه باشد.') });
export const SpaceActiveInput = z.object({ active: z.boolean() });

const optNum = z.coerce.number();
export const SpaceSearchQuery = z.object({
  q: z.string().trim().max(80).optional(),
  sportId: z.string().optional(),
  cityId: z.string().optional(),
  minPrice: optNum.int().min(0).optional(),
  maxPrice: optNum.int().min(0).optional(),
  pricingType: z.enum([PricingType.Hourly, PricingType.Session]).optional(),
  day: optNum.int().min(0).max(6).optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(50).default(12),
});
export type SpaceSearchQuery = z.infer<typeof SpaceSearchQuery>;

export interface SpaceDto extends Omit<SpaceInput, 'imageFileIds'> {
  id: string;
  ownerKind: 'club' | 'coach';
  ownerName: string;
  clubName?: string;
  status: SpaceStatus;
  rejectionReason?: string;
  imageFileIds?: string[];
  imageUrls: string[];
  createdAt: string;
  updatedAt: string;
}
export interface SpaceCard {
  id: string;
  name: string;
  clubName?: string;
  sportId: string;
  cityId: string;
  imageUrl?: string;
  pricingType: PricingType;
  basePrice: number;
  capacity: number;
}
