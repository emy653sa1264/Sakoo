import { z } from 'zod';
import { toPersianDigits } from './normalize';

export const LEAGUE_STAGES = 16;
export const POINTS_PER_STAGE = 100;
/** A badge is earned after every this many stages. */
export const STAGES_PER_BADGE = 4;

export const LeagueMissionKinds = ['attendance', 'checkin', 'lesson', 'coach', 'parent'] as const;
export type LeagueMissionKind = (typeof LeagueMissionKinds)[number];
export const LeagueMissionKindLabels: Record<LeagueMissionKind, string> = {
  attendance: 'حضور در کلاس (خودکار)',
  checkin: 'ثبت تمرین چالش (خودکار)',
  lesson: 'گذراندن درس دوره (خودکار)',
  coach: 'تأیید مربی',
  parent: 'تأیید والدین',
};

export const LeagueMissionInput = z
  .object({
    kind: z.enum(LeagueMissionKinds),
    title: z.string().trim().min(2, 'عنوان مأموریت را وارد کنید.').max(120),
    target: z.number().int('تعداد باید عدد صحیح باشد.').min(1).max(60),
  })
  .strict();
export type LeagueMission = z.infer<typeof LeagueMissionInput>;
export const LeagueStageInput = z.object({ title: z.string().trim().min(2, 'عنوان مرحله را وارد کنید.').max(80), missions: z.array(LeagueMissionInput).min(1).max(3) }).strict();
export type LeagueStage = z.infer<typeof LeagueStageInput>;
export const LeagueInput = z
  .object({
    title: z.string().trim().min(2, 'عنوان لیگ را وارد کنید.').max(120),
    /** Toman; 0 = free. */
    fee: z.number().int('مبلغ باید عدد صحیح باشد.').min(0).max(50_000_000).default(0),
    days: z.number().int().min(7, 'حداقل ۷ روز.').max(90, 'حداکثر ۹۰ روز.').default(30),
    stages: z.array(LeagueStageInput).min(1).max(LEAGUE_STAGES),
  })
  .strict();
export type LeagueInput = z.input<typeof LeagueInput>;
export const LeagueApproval = z.object({ entryId: z.string(), stage: z.number().int().min(0), mission: z.number().int().min(0) }).strict();

/** The starting plan the admin edits: a month of 16 stages. Targets add up across stages. */
export function defaultLeagueStages(): LeagueStage[] {
  const coach = ['اجرای برنامهٔ تمرینی', 'فعالیت باشگاهی', 'همراهی والدین', 'ارزیابی مربی'];
  return Array.from({ length: LEAGUE_STAGES }, (_, i) => {
    const auto: LeagueMission =
      i % 2 === 0 ? { kind: 'attendance', title: 'حضور در کلاس', target: 1 }
      : i % 4 === 1 ? { kind: 'checkin', title: 'ثبت تمرین چالش', target: 2 }
      : { kind: 'lesson', title: 'گذراندن درس', target: 1 };
    return { title: `مرحلهٔ ${toPersianDigits(i + 1)}`, missions: i % 2 ? [auto, { kind: i % 8 === 5 ? 'parent' : 'coach', title: coach[((i - 1) / 2) % 4]!, target: 1 }] : [auto] };
  });
}

export interface LeagueStageProgress {
  done: boolean;
  locked: boolean;
  missions: { done: boolean; have: number }[];
}

/**
 * Stages open one after another. Activity is used up in stage order: a class attended for stage 1 does not count again later.
 * `approved` holds the coach and parent missions as `stage:mission`.
 */
export function leagueProgress(stages: LeagueStage[], counts: Record<'attendance' | 'checkin' | 'lesson', number>, approved: string[]): LeagueStageProgress[] {
  const used = { attendance: 0, checkin: 0, lesson: 0 };
  let open = true;
  return stages.map((s, i) => {
    const locked = !open;
    const missions = s.missions.map((m, j) => {
      if (m.kind === 'coach' || m.kind === 'parent') {
        const done = !locked && approved.includes(`${i}:${j}`);
        return { done, have: done ? m.target : 0 };
      }
      const have = locked ? 0 : Math.min(m.target, Math.max(0, counts[m.kind] - used[m.kind]));
      used[m.kind] += m.target;
      return { done: have >= m.target, have };
    });
    const done = !locked && missions.every((m) => m.done);
    open = done;
    return { done, locked, missions };
  });
}

export interface LeagueDto {
  id: string;
  title: string;
  fee: number;
  startsAt: string;
  endsAt: string;
  active: boolean;
  ended: boolean;
  players: number;
  stages: LeagueStage[];
  me?: { points: number; stagesDone: number; rank: number; progress: LeagueStageProgress[] };
  ranking: { name: string; points: number; me: boolean }[];
}
export interface LeaguePendingDto {
  entryId: string;
  stage: number;
  mission: number;
  studentName: string;
  leagueTitle: string;
  stageTitle: string;
  missionTitle: string;
}
