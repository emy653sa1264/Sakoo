import { z } from 'zod';
import { normalizeMobile } from './normalize';

export const CourseStatusLabels = { pending: 'در انتظار تأیید', published: 'منتشرشده', rejected: 'رد شده', hidden: 'پنهان' } as const;
export type CourseStatus = keyof typeof CourseStatusLabels;
export type CourseType = 'platform' | 'coach';
/** `parents`: sold in the parents section only. */
export const CourseAudiences = ['all', 'parents'] as const;
export type CourseAudience = (typeof CourseAudiences)[number];

export const LessonInput = z
  .object({
    id: z.string().max(40).optional(),
    title: z.string().trim().min(2, 'عنوان درس را وارد کنید.').max(120),
    text: z.string().trim().max(5000).default(''),
    videoFileId: z.string().max(40).optional(),
  })
  .strict()
  .refine((l) => l.text || l.videoFileId, { path: ['text'], message: 'هر درس متن یا ویدئو لازم دارد.' });

export const CourseInput = z
  .object({
    title: z.string().trim().min(2, 'عنوان دوره را وارد کنید.').max(120),
    description: z.string().trim().max(2000).default(''),
    price: z.number().int('قیمت باید عدد صحیح باشد.').min(0).max(50_000_000),
    lessons: z.array(LessonInput).min(1, 'حداقل یک درس اضافه کنید.').max(100),
    audience: z.enum(CourseAudiences).default('all'),
    /** Admin (platform) courses only: the teaching coach. */
    teacherMobile: z.string().optional().transform((v) => (v ? (normalizeMobile(v) ?? 'invalid') : undefined)),
  })
  .strict();
export type CourseInput = z.input<typeof CourseInput>;

export const CourseReview = z.object({ status: z.enum(['published', 'rejected', 'hidden']), reason: z.string().trim().max(500).default('') }).strict();

export interface LessonDto {
  id: string;
  title: string;
  /** Content is present only for people with access. */
  text?: string;
  videoFileId?: string;
  hasVideo: boolean;
  done: boolean;
}
export interface CourseDto {
  id: string;
  type: CourseType;
  audience: CourseAudience;
  title: string;
  description: string;
  price: number;
  status: CourseStatus;
  rejectReason: string;
  teacherName: string;
  teacherMobile?: string;
  lessonCount: number;
  enrolled: boolean;
  canView: boolean;
  lessons: LessonDto[];
}

export const CoachIncomeSources = ['parents', 'tuition', 'courses', 'clubs', 'store', 'spaces', 'other'] as const;
export type CoachIncomeSource = (typeof CoachIncomeSources)[number];
export const CoachIncomeSourceLabels: Record<CoachIncomeSource, string> = {
  parents: 'بخش والدین',
  tuition: 'شهریه',
  courses: 'دوره‌ها',
  clubs: 'کلوب و مسابقات',
  store: 'فروشگاه',
  spaces: 'فضای تمرینی',
  other: 'چالش و سایر',
};
export interface CoachAnalyticsDto {
  total: number;
  bySource: Record<CoachIncomeSource, number>;
  months: { label: string; total: number; bySource: Record<CoachIncomeSource, number> }[];
  activeStudents: number;
  newStudents: number;
  courseBuyers: number;
  /** Latest first. `gross` / `platform` are null where the purchase is unknown. */
  transactions: { id: string; at: string; description: string; source: CoachIncomeSource; gross: number | null; coach: number; platform: number | null }[];
}
