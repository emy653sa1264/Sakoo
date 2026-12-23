import { z } from 'zod';
import { normalizePersianText } from './normalize';

/** Reports for club managers and organizations, computed from the club's active coaches. */
export interface AttendanceCounts {
  sessions: number;
  present: number;
  late: number;
  absent: number;
  /** Percent of marks that are present or late; null without any mark. */
  rate: number | null;
}
export interface ClubClassRow {
  id: string;
  title: string;
  disciplineName: string;
  level?: string;
  location?: string;
  schedule: { weekday: number; start: string; end: string }[];
  capacity: number;
  students: number;
  coachName: string;
}
export interface ClubProgramRow {
  id: string;
  title: string;
  disciplineName: string;
  level?: string;
  weeks: number;
  currentWeek: number;
  sessionsPerWeek: number;
  students: number;
  coachName: string;
}
export interface ClubAttendanceDto {
  /** Jalali month name and year. */
  label: string;
  total: AttendanceCounts;
  rows: ({ id: string; title: string; coachName: string } & AttendanceCounts)[];
}
export interface ClubProgressRow {
  studentId: string;
  name: string;
  coachName: string;
  skills: number;
  average: number;
  updatedAt: string;
}
export interface ClubFinanceDto {
  balance: number;
  income: number;
  expense: number;
  months: { label: string; income: number; expense: number }[];
  kinds: { label: string; total: number }[];
}
export interface ClubJoinRow {
  name: string;
  coachName: string;
  since: string;
}

export const AnnouncementAudiences = ['all', 'coaches', 'students'] as const;
export type AnnouncementAudience = (typeof AnnouncementAudiences)[number];
export const AnnouncementAudienceLabels: Record<AnnouncementAudience, string> = {
  all: 'همه',
  coaches: 'مربیان',
  students: 'هنرجویان و والدین',
};
const text = (min: number, max: number, message: string) => z.string().transform(normalizePersianText).pipe(z.string().min(min, message).max(max));
export const AnnouncementInput = z
  .object({
    title: text(3, 80, 'عنوان را وارد کنید.'),
    body: text(3, 600, 'متن اطلاعیه را وارد کنید.'),
    audience: z.enum(AnnouncementAudiences),
  })
  .strict();
export type AnnouncementInput = z.infer<typeof AnnouncementInput>;
export interface AnnouncementDto {
  id: string;
  title: string;
  body: string;
  audience: AnnouncementAudience;
  recipients: number;
  createdAt: string;
}

export interface OrgProfileDto {
  organizationName: string;
  position: string;
  representative: string;
  provinceName: string;
  cityName: string;
  approvedAt?: string;
}
export interface OrgCoachRow {
  name: string;
  coachCode?: string;
  disciplines: string[];
  clubs: string[];
  students: number;
}
export interface OrgReportDto {
  /** Jalali month the attendance covers. */
  label: string;
  clubs: { id: string; name: string; cityName: string; coaches: number; students: number; classes: number; programs: number; attendanceRate: number | null; averageProgress: number | null }[];
  disciplines: { name: string; classes: number; capacity: number; students: number; programs: number }[];
}
