import { z } from 'zod';

const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'تاریخ معتبر نیست.');

export const ChallengeInput = z
  .object({
    title: z.string().trim().min(2, 'عنوان را وارد کنید.').max(100),
    description: z.string().trim().max(1000).default(''),
    /** Toman; 0 = free. */
    fee: z.number().int('مبلغ باید عدد صحیح باشد.').min(0).max(50_000_000),
    startDate: day,
    endDate: day,
    /** Number of distinct days the participant must check in. */
    target: z.number().int().min(1, 'هدف حداقل یک روز است.').max(366),
  })
  .strict()
  .refine((c) => c.endDate >= c.startDate, { path: ['endDate'], message: 'پایان نباید قبل از شروع باشد.' })
  .refine((c) => (Date.parse(c.endDate) - Date.parse(c.startDate)) / 86_400_000 + 1 >= c.target, { path: ['target'], message: 'هدف از تعداد روزهای چالش بیشتر است.' });
export type ChallengeInput = z.infer<typeof ChallengeInput>;

export const ChallengePatch = z.object({ active: z.boolean() }).strict();

export interface ChallengeDto extends ChallengeInput {
  id: string;
  active: boolean;
  /** The viewer's participation, if joined. */
  entry?: { days: string[]; completed: boolean };
}

export const CoachAdInput = z
  .object({
    title: z.string().trim().min(2, 'عنوان تبلیغ را وارد کنید.').max(80),
    body: z.string().trim().max(300).default(''),
    linkUrl: z.union([z.literal(''), z.string().trim().max(300).url('نشانی معتبر نیست.').startsWith('https://', 'نشانی باید با https:// شروع شود.')]).default(''),
    active: z.boolean(),
  })
  .strict();
export type CoachAdInput = z.infer<typeof CoachAdInput>;

export const CoachAdModeration = z.object({ blocked: z.boolean() }).strict();

export interface CoachAdDto extends CoachAdInput {
  id: string;
  coachName: string;
  /** Hidden by the admin. */
  blocked: boolean;
}
