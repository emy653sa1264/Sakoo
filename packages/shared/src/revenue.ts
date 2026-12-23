import { z } from 'zod';
import type { CoachShareKind, CoachShareRule } from './wallet';

/** The one percent arithmetic of every revenue split: whole Toman, floored. */
export const percentOf = (base: number, percent: number) => Math.floor((base * percent) / 100);

/** Splits a gross amount: the coach gets the floored percent of gross, the platform keeps the rest. */
export function splitGross(gross: number, coachPercent: number) {
  const coachAmount = percentOf(Math.max(0, gross), Math.min(100, Math.max(0, coachPercent)));
  return { coachAmount, platformAmount: Math.max(0, gross) - coachAmount };
}

/** Admin-managed split rules (percent of gross). */
export interface RevenueSettings {
  /** The organizer's share of a competition run by a club or coach; null = follow the platform commission. */
  competitionCoachPercent: number | null;
  /** The athlete's coaches' share of a competition run by the platform itself. */
  platformCompetitionCoachPercent: number;
  /** The buyer's coaches' share of a challenge fee. */
  challengeCoachPercent: number;
  /** The player's coaches' share of a league entry fee. */
  leagueCoachPercent: number;
  /** The coach's share of a service sold in the parents section. */
  parentsCoachPercent: number;
  /** The teaching coach's share of a platform course. */
  platformCourseCoachPercent: number;
  /** The coach's share of their own course. */
  coachCourseCoachPercent: number;
  /** The coach's share of tuition; 100 = no platform cut. */
  tuitionCoachPercent: number;
  /** The judges' share of a club fee, split between the three panel judges; 0 = flat fees per evaluation instead. */
  clubJudgesPercent: number;
}
export const DEFAULT_REVENUE_SETTINGS: RevenueSettings = {
  competitionCoachPercent: null,
  platformCompetitionCoachPercent: 15,
  challengeCoachPercent: 0,
  leagueCoachPercent: 0,
  parentsCoachPercent: 85,
  platformCourseCoachPercent: 5,
  coachCourseCoachPercent: 85,
  tuitionCoachPercent: 100,
  clubJudgesPercent: 30,
};

const percent = z.number().int('درصد باید عدد صحیح باشد.').min(0, 'درصد نمی‌تواند منفی باشد.').max(100, 'درصد حداکثر ۱۰۰ است.');
export const RevenueSettingsPatch = z
  .object({
    competitionCoachPercent: percent.nullable(),
    platformCompetitionCoachPercent: percent,
    challengeCoachPercent: percent,
    leagueCoachPercent: percent,
    parentsCoachPercent: percent,
    platformCourseCoachPercent: percent,
    coachCourseCoachPercent: percent,
    tuitionCoachPercent: percent,
    clubJudgesPercent: percent,
  })
  .partial()
  .strict();

// ── the revenue sharing engine ───────────────────────────────────────────

/** Every kind of sale SEKO takes money for. `space` and organizer-run competitions follow the commission rules instead. */
export const RevenueServices = ['club', 'store', 'challenge', 'league', 'competition', 'parents', 'platformCourse', 'coachCourse', 'tuition', 'space'] as const;
export type RevenueService = (typeof RevenueServices)[number];
export const RevenueServiceLabels: Record<RevenueService, string> = {
  club: 'کلوب حرفه‌ای',
  store: 'فروشگاه',
  challenge: 'چالش‌ها',
  league: 'لیگ‌ها',
  competition: 'مسابقات',
  parents: 'بخش والدین',
  platformCourse: 'دوره‌های سکو',
  coachCourse: 'دوره‌های اختصاصی مربی',
  tuition: 'شهریه',
  space: 'رزرو فضای تمرینی',
};
/** Services whose split is a rule of the admin table. */
export type RuledService = Exclude<RevenueService, 'space'>;

export interface RevenueSplit {
  gross: number;
  coach: number;
  judges: number;
  platform: number;
}
export interface RevenueRules {
  revenue: RevenueSettings;
  coachShare: Record<CoachShareKind, CoachShareRule>;
}

/** The share (Toman) a rule yields on `amount`: floor of the percent, or the fixed amount; never more than the purchase. */
export function shareOf(rule: CoachShareRule, amount: number): number {
  if (!rule.enabled || amount <= 0) return 0;
  return Math.min(rule.mode === 'percent' ? percentOf(amount, rule.value) : rule.value, amount);
}

function coachPart(service: RuledService, gross: number, { revenue: r, coachShare }: RevenueRules): number {
  switch (service) {
    case 'club': return shareOf(coachShare.club_fee, gross);
    case 'store': return shareOf(coachShare.shop_order, gross);
    case 'challenge': return percentOf(gross, r.challengeCoachPercent);
    case 'league': return percentOf(gross, r.leagueCoachPercent);
    case 'competition': return percentOf(gross, r.platformCompetitionCoachPercent);
    case 'parents': return percentOf(gross, r.parentsCoachPercent);
    case 'platformCourse': return percentOf(gross, r.platformCourseCoachPercent);
    case 'coachCourse': return percentOf(gross, r.coachCourseCoachPercent);
    case 'tuition': return percentOf(gross, r.tuitionCoachPercent);
  }
}

/** The one place a sale is divided: by service, from the admin's rules. The parts always add up to `gross`. */
export function splitRevenue(service: RuledService, amount: number, rules: RevenueRules): RevenueSplit {
  const gross = Math.max(0, amount);
  const judges = service === 'club' ? percentOf(gross, rules.revenue.clubJudgesPercent) : 0;
  const coach = Math.min(coachPart(service, gross, rules), gross - judges);
  return { gross, coach, judges, platform: gross - judges - coach };
}

/** Admin report: what each service sold and who got it. `others` = sellers and revenue-share beneficiaries. */
export interface RevenueReportRow {
  service: RevenueService;
  count: number;
  gross: number;
  coach: number;
  judges: number;
  others: number;
  platform: number;
}
export interface RevenueReportDto {
  rows: RevenueReportRow[];
  total: Omit<RevenueReportRow, 'service'>;
}
