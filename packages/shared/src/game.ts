import { z } from 'zod';

/** The gamification engine: healthy activity earns points, points make levels, missions add bonus points. No money value. */
export const GameActivityKinds = ['attendance', 'checkin', 'lesson', 'badge', 'competition', 'steps', 'weight', 'family'] as const;
export type GameActivityKind = (typeof GameActivityKinds)[number];
export const GameActivityLabels: Record<GameActivityKind, string> = {
  attendance: 'حضور در کلاس',
  checkin: 'ثبت تمرین چالش',
  lesson: 'گذراندن درس',
  badge: 'دریافت نشان',
  competition: 'شرکت در مسابقه',
  steps: 'پیاده‌روی (هر ۱۰۰۰ قدم)',
  weight: 'ثبت وزن هفتگی',
  family: 'فعالیت خانوادگی',
};

/** Points per activity; the admin edits them. */
export type GamePoints = Record<GameActivityKind, number>;
export const DEFAULT_GAME_POINTS: GamePoints = { attendance: 20, checkin: 10, lesson: 15, badge: 50, competition: 30, steps: 1, weight: 5, family: 15 };
export const GamePointsPatch = z
  .object(Object.fromEntries(GameActivityKinds.map((k) => [k, z.number().int('امتیاز باید عدد صحیح باشد.').min(0).max(1000)])) as Record<GameActivityKind, z.ZodNumber>)
  .partial()
  .strict();

/** The games on offer; a mission belongs to one. */
export const Games = ['walk', 'weight', 'streak', 'compete', 'skill', 'family'] as const;
export type Game = (typeof Games)[number];
export const GameLabels: Record<Game, string> = {
  walk: 'پیاده‌روی',
  weight: 'تنظیم وزن',
  streak: 'لیگ استمرار',
  compete: 'رقابت',
  skill: 'مهارت‌آموزی',
  family: 'فعالیت خانوادگی',
};

/** What a mission counts: steps walked, distinct active days, or how many times an activity was done. */
export const GameMetrics = ['steps', 'active_days', 'attendance', 'checkin', 'lesson', 'competition', 'weight', 'family'] as const;
export type GameMetric = (typeof GameMetrics)[number];
export const GameMetricLabels: Record<GameMetric, string> = {
  steps: 'قدم',
  active_days: 'روز فعال',
  attendance: 'حضور در کلاس',
  checkin: 'ثبت تمرین چالش',
  lesson: 'درس',
  competition: 'مسابقه',
  weight: 'ثبت وزن',
  family: 'فعالیت خانوادگی',
};
export const GamePeriods = ['day', 'week', 'month'] as const;
export type GamePeriod = (typeof GamePeriods)[number];
export const GamePeriodLabels: Record<GamePeriod, string> = { day: 'روزانه', week: 'هفتگی', month: 'ماهانه' };

const httpsUrl = z.union([z.literal(''), z.string().trim().max(300).url('نشانی معتبر نیست.').startsWith('https://', 'نشانی باید با https:// شروع شود.')]);
export const GameMissionInput = z
  .object({
    title: z.string().trim().min(2, 'عنوان مأموریت را وارد کنید.').max(120),
    game: z.enum(Games),
    metric: z.enum(GameMetrics),
    target: z.number().int('هدف باید عدد صحیح باشد.').min(1, 'هدف حداقل ۱ است.').max(1_500_000),
    period: z.enum(GamePeriods),
    points: z.number().int('امتیاز باید عدد صحیح باشد.').min(1, 'امتیاز حداقل ۱ است.').max(1000),
    /** Shown beside the mission; the sponsor's contract is outside the platform. */
    sponsorName: z.string().trim().max(80).default(''),
    sponsorUrl: httpsUrl.default(''),
  })
  .strict();
export type GameMissionInput = z.infer<typeof GameMissionInput>;
export const GameMissionPatch = z.object({ active: z.boolean() }).strict();

/** Runs by itself from the first day; the admin stops or adds missions. */
export const DEFAULT_GAME_MISSIONS: (GameMissionInput & { key: string })[] = [
  { key: 'walk-day', title: '۶۰۰۰ قدم امروز', game: 'walk', metric: 'steps', target: 6000, period: 'day', points: 10 },
  { key: 'walk-week', title: '۴۰ هزار قدم در هفته', game: 'walk', metric: 'steps', target: 40_000, period: 'week', points: 40 },
  { key: 'streak-week', title: '۵ روز فعال در هفته', game: 'streak', metric: 'active_days', target: 5, period: 'week', points: 50 },
  { key: 'weight-week', title: 'ثبت وزن این هفته', game: 'weight', metric: 'weight', target: 1, period: 'week', points: 10 },
  { key: 'class-week', title: '۲ حضور در کلاس', game: 'streak', metric: 'attendance', target: 2, period: 'week', points: 30 },
  { key: 'skill-week', title: '۲ درس آموزشی', game: 'skill', metric: 'lesson', target: 2, period: 'week', points: 30 },
  { key: 'family-week', title: '۲ فعالیت خانوادگی', game: 'family', metric: 'family', target: 2, period: 'week', points: 40 },
  { key: 'compete-month', title: 'شرکت در یک مسابقه', game: 'compete', metric: 'competition', target: 1, period: 'month', points: 60 },
].map((m) => ({ sponsorName: '', sponsorUrl: '', ...m }) as GameMissionInput & { key: string });

export const MAX_DAILY_STEPS = 40_000;
/** What the player reports. Attendance, check-ins, lessons, badges and competitions count by themselves. */
export const GameLogInput = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('steps'), value: z.number().int('تعداد قدم باید عدد صحیح باشد.').min(1, 'تعداد قدم را وارد کنید.').max(MAX_DAILY_STEPS, 'حداکثر ۴۰ هزار قدم در روز ثبت می‌شود.') }).strict(),
  z.object({ kind: z.literal('weight'), value: z.number().min(10, 'وزن معتبر نیست.').max(300, 'وزن معتبر نیست.') }).strict(),
  z.object({ kind: z.literal('family'), childId: z.string().max(40) }).strict(),
]);
export type GameLogInput = z.infer<typeof GameLogInput>;

const LEVEL_NAMES = ['تازه‌کار', 'فعال', 'پرتلاش', 'پیشرو', 'قهرمان', 'استاد', 'اسطوره'];
/** Total points at which `level` (1-based) starts: 0, 100, 300, 600, 1000, … */
export const levelStart = (level: number) => 50 * level * (level - 1);
export interface GameLevel {
  level: number;
  name: string;
  from: number;
  next: number;
}
export function levelOf(points: number): GameLevel {
  let level = 1;
  while (points >= levelStart(level + 1)) level++;
  return { level, name: LEVEL_NAMES[Math.min(level, LEVEL_NAMES.length) - 1]!, from: levelStart(level), next: levelStart(level + 1) };
}

export interface GameMissionDto extends GameMissionInput {
  id: string;
  active: boolean;
}
export interface GameDto {
  points: number;
  weekPoints: number;
  level: GameLevel;
  /** Consecutive active days up to today (or yesterday, while today can still be saved). */
  streak: number;
  todaySteps: number;
  /** The weight game is for adults only. */
  canLogWeight: boolean;
  /** Private: only the player sees it. */
  weights: { day: string; value: number }[];
  /** The caller's linked children, and whether today's family activity is logged. */
  children: { id: string; name: string; doneToday: boolean }[];
  missions: (GameMissionDto & { have: number; done: boolean })[];
}
export interface GameBoardRow {
  name: string;
  points: number;
  me: boolean;
}
export interface GameBoardDto {
  rows: GameBoardRow[];
  /** The caller's place, also when outside the shown rows. */
  myRank?: number;
}
export const GameBoardQuery = z.object({ scope: z.enum(['people', 'teams']).default('people'), period: z.enum(['week', 'all']).default('week') });
export type GameBoardQuery = z.infer<typeof GameBoardQuery>;
export interface AdminGameDto {
  points: GamePoints;
  stats: { players: number; points: number; missionsDone: number };
  missions: (GameMissionDto & { completions: number })[];
}
