import type { AttendanceStatus } from '@seko/shared';

/** Mirrors of the API DTOs in apps/api/src/training/family.service.ts (dates arrive as ISO strings). */

export interface AttendanceSummary {
  present: number;
  late: number;
  absent: number;
  /** 0–100 or null when nothing was recorded. */
  rate: number | null;
}

export interface NextMeeting {
  classId: string;
  classTitle: string;
  location?: string;
  /** YYYY-MM-DD (Tehran). */
  date: string;
  start: string;
  end: string;
  startsAt: string;
}

export interface ProgramItem {
  id: string;
  week: number;
  title: string;
  detail?: string;
  durationMin?: number;
}

export interface StudentDashboard {
  id: string;
  name: string;
  photoFileId?: string;
  belt?: string;
  level?: string;
  /** First coach (where one fits); `coaches` lists all of them, oldest first. */
  coach: { id: string; name: string; coachCode?: string } | null;
  coaches: { id: string; name: string; coachCode?: string; photoFileId?: string }[];
  nearestGoal: { skillKey: string; skillName: string; value: number; remaining: number } | null;
  nextSession: NextMeeting | null;
  attendanceMonth: AttendanceSummary & { total: number };
  todayTraining: { programId: string; title: string; currentWeek: number; weeks: number; items: ProgramItem[] } | null;
  badgeCount: number;
  unreadNotifications: number;
}

export interface CoachInfo {
  id: string;
  name: string;
  photoFileId?: string;
  coachCode?: string;
  disciplines: string[];
  city?: string;
}

/** A coach who added this (existing) student account and waits for an answer. */
export interface CoachInvite extends CoachInfo {
  invitedAt: string;
}

export interface AttendanceRow {
  sessionId: string;
  classId: string;
  classTitle: string;
  date: string;
  start: string;
  status: AttendanceStatus;
}

export interface AttendanceDto {
  summary: AttendanceSummary;
  recent: AttendanceRow[];
}

export interface StudentProgram {
  id: string;
  title: string;
  disciplineId: string;
  level?: string;
  weeks: number;
  sessionsPerWeek: number;
  currentWeek: number;
  progressPercent: number;
  endsOn: string;
  thisWeek: ProgramItem[];
}

export interface SkillHistoryEntry {
  value: number;
  delta: number;
  note?: string;
  at: string;
}

export interface SkillProgressDto {
  skillKey: string;
  skillName: string;
  value: number;
  updatedAt: string;
  /** Newest first. */
  history: SkillHistoryEntry[];
}

export interface EarnedBadge {
  id: string;
  key: string;
  kind: 'skill' | 'attendance' | 'manual' | string;
  title: string;
  awardedAt: string;
}

export interface BadgesDto {
  earned: EarnedBadge[];
  locked: { key: string; title: string; value: number }[];
  certificates: unknown[];
}

export interface LinkCode {
  code: string;
  expiresAt: string;
}

export interface ChildSummary {
  id: string;
  name: string;
  photoFileId?: string;
  belt?: string;
  coachId?: string;
  coachName?: string;
  coaches: { id: string; name: string }[];
}

export interface ChildDashboard {
  child: { id: string; name: string; photoFileId?: string; belt?: string; level?: string };
  today: { classTitle: string; start: string; status: AttendanceStatus; recordedAt?: string } | null;
  week: { attended: number; total: number; progressDelta: number; newBadges: number };
  coach: { id: string; name: string; photoFileId?: string } | null;
  coaches: { id: string; name: string; photoFileId?: string }[];
  nextSession: NextMeeting | null;
  tuition: null;
}

export interface StudentClass {
  id: string;
  title: string;
  disciplineName: string;
  level?: string;
  location?: string;
  /** weekday 0 = Saturday. */
  schedule: { weekday: number; start: string; end: string }[];
  feeToman: number;
  coachId: string;
  coachName: string;
  nextSession: NextMeeting | null;
}
