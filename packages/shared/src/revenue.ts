import { z } from 'zod';

/** The one percent arithmetic of every revenue split: whole Toman, floored. */
export const percentOf = (base: number, percent: number) => Math.floor((base * percent) / 100);

/** Splits a gross amount: the coach gets the floored percent of gross, the platform keeps the rest. */
export function splitGross(gross: number, coachPercent: number) {
  const coachAmount = percentOf(Math.max(0, gross), Math.min(100, Math.max(0, coachPercent)));
  return { coachAmount, platformAmount: Math.max(0, gross) - coachAmount };
}

/** Admin-managed split rules (percent of gross). */
export interface RevenueSettings {
  /** The organizer's share of a competition fee; null = follow the platform commission. */
  competitionCoachPercent: number | null;
  /** The buyer's coaches' share of a challenge fee. */
  challengeCoachPercent: number;
  /** The teaching coach's share of a platform course. */
  platformCourseCoachPercent: number;
  /** The coach's share of their own course. */
  coachCourseCoachPercent: number;
  /** The coach's share of tuition; 100 = no platform cut. */
  tuitionCoachPercent: number;
  /** The judges' share of a club fee, split between the three panel judges; 0 = flat fees per evaluation instead. */
  clubJudgesPercent: number;
}
export const DEFAULT_REVENUE_SETTINGS: RevenueSettings = { competitionCoachPercent: null, challengeCoachPercent: 0, platformCourseCoachPercent: 5, coachCourseCoachPercent: 85, tuitionCoachPercent: 100, clubJudgesPercent: 30 };

const percent = z.number().int('درصد باید عدد صحیح باشد.').min(0, 'درصد نمی‌تواند منفی باشد.').max(100, 'درصد حداکثر ۱۰۰ است.');
export const RevenueSettingsPatch = z.object({ competitionCoachPercent: percent.nullable(), challengeCoachPercent: percent, platformCourseCoachPercent: percent, coachCourseCoachPercent: percent, tuitionCoachPercent: percent, clubJudgesPercent: percent }).partial().strict();
