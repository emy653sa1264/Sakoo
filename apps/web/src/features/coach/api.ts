/**
 * Coach area API layer. Types mirror the DTOs in apps/api/src/training/** and sport-clubs (coach invites).
 * Every path here exists in the API; nothing is mocked.
 */
import type { AttendanceStatus } from '@seko/shared';
import { api } from '@/lib/api';

export interface ScheduleSlot {
  /** 0 = Saturday … 6 = Friday (Tehran). */
  weekday: number;
  start: string;
  end: string;
}

export interface PersonRef {
  id: string;
  name: string;
  photoFileId?: string;
}

export interface ClassDto {
  id: string;
  title: string;
  disciplineId: string;
  disciplineName: string;
  level?: string;
  location?: string;
  schedule: ScheduleSlot[];
  capacity: number;
  feeToman: number;
  studentCount: number;
  programId?: string;
  active: boolean;
  createdAt: string;
}
export interface ClassDetail extends ClassDto {
  students: PersonRef[];
}
export interface ClassInputBody {
  title: string;
  disciplineId: string;
  level?: string;
  location?: string;
  schedule: ScheduleSlot[];
  capacity: number;
  feeToman: number;
}

export interface Counts {
  present: number;
  late: number;
  absent: number;
}

export interface AgendaItem {
  classId: string;
  classTitle: string;
  location?: string;
  level?: string;
  start: string;
  end: string;
  studentCount: number;
  sessionId: string | null;
  recorded: boolean;
  counts: Counts | null;
}

export interface SessionDto {
  id: string;
  classId: string;
  date: string;
  start: string;
  end: string;
  startsAt: string;
  recorded: boolean;
  recordedAt?: string;
  counts: Counts;
}
export interface SessionStudent extends PersonRef {
  status: AttendanceStatus | null;
  attendanceRate: number | null;
  absentStreak: number;
}
export interface SessionDetail extends SessionDto {
  classTitle: string;
  location?: string;
  students: SessionStudent[];
}

export interface CoachDashboard {
  firstName: string;
  date: string;
  todayClassCount: number;
  nextSession: {
    classId: string;
    classTitle: string;
    location?: string;
    date: string;
    start: string;
    end: string;
    startsAt: string;
    startsInMinutes: number;
    studentCount: number;
    programTitle?: string;
  } | null;
  stats: {
    activeStudents: { value: number; newThisMonth: number };
    attendanceRate: { value: number | null; deltaVsLastMonth: number | null };
    revenue: { estimated: boolean; toman: number; deltaPercent: number | null };
    overdueTuition: { estimated: boolean; students: number; toman: number };
  };
  attendanceWeekly: { week: number; weekStart: string; rate: number | null }[];
  attendanceTarget: number;
  revenueMonthly: { year: number; month: number; monthName: string; toman: number }[];
  today: (AgendaItem & { state: 'recorded' | 'unrecorded' | 'next' | 'upcoming'; programTitle?: string })[];
  nearBadge: { studentId: string; name: string; skillKey: string; skillName: string; value: number }[];
  attention: {
    absentStreaks: { studentId: string; name: string; count: number; classTitle: string }[];
    pendingRequests: number;
    programsToUpdate: { programId: string; title: string; updatedAt: string }[];
  };
  badges: { studentRequests: number; unreadNotifications: number };
}

export interface StudentRow extends PersonRef {
  belt?: string;
  level?: string;
  classes: { id: string; title: string }[];
  attendanceRate: number | null;
}

export interface SkillDto {
  skillKey: string;
  skillName: string;
  value: number;
  lastDelta: number;
  updatedAt: string;
}
export interface BadgeDto {
  id: string;
  key: string;
  kind: 'skill' | 'attendance' | 'manual';
  title: string;
  awardedAt: string;
}
export interface StudentDetail extends PersonRef {
  belt?: string;
  level?: string;
  classes: { id: string; title: string }[];
  skills: SkillDto[];
  badges: BadgeDto[];
  attendance: Counts & {
    rate: number | null;
    recent: { sessionId: string; classId: string; classTitle: string; date: string; start: string; status: AttendanceStatus }[];
  };
}

export interface ProgressRecord {
  skillKey: string;
  skillName: string;
  value: number;
  updatedAt: string;
  history: { value: number; delta: number; note?: string; at: string }[];
}

export interface TemplateSummary {
  id: string;
  title: string;
  disciplineId: string;
  disciplineName: string;
  level: string;
  description: string;
  weeks: number;
  sessionsPerWeek: number;
  itemCount: number;
}
export interface ProgramItem {
  id: string;
  week: number;
  title: string;
  detail?: string;
  durationMin?: number;
}
interface ProgramBase {
  id: string;
  templateId?: string;
  title: string;
  disciplineId: string;
  disciplineName: string;
  level?: string;
  description?: string;
  weeks: number;
  sessionsPerWeek: number;
  startsOn: string;
  currentWeek: number;
  assignedStudentCount: number;
  studentIds: string[];
  classIds: string[];
  updatedAt: string;
}
export interface ProgramSummary extends ProgramBase {
  itemCount: number;
}
export interface ProgramDetail extends ProgramBase {
  items: ProgramItem[];
}
export type ProgramCreateBody =
  | { templateId: string; title?: string }
  | {
      title: string;
      disciplineId: string;
      level?: string;
      description?: string;
      weeks: number;
      sessionsPerWeek: number;
      items: Omit<ProgramItem, 'id'>[];
    };

export interface ClubInvite {
  clubId: string;
  name: string;
  provinceName?: string;
  cityName?: string;
  disciplines: { id: string; name: string }[];
}

/* ---------- query keys ---------- */

export const coachKeys = {
  all: ['coach'] as const,
  dashboard: () => ['coach', 'dashboard'] as const,
  classes: (all = false) => ['coach', 'classes', { all }] as const,
  class: (id: string) => ['coach', 'class', id] as const,
  classSessions: (id: string) => ['coach', 'class', id, 'sessions'] as const,
  day: (date?: string) => ['coach', 'day', date ?? 'today'] as const,
  session: (id: string) => ['coach', 'session', id] as const,
  students: () => ['coach', 'students'] as const,
  student: (id: string) => ['coach', 'student', id] as const,
  progress: (id: string) => ['coach', 'student', id, 'progress'] as const,
  templates: (disciplineId?: string) => ['coach', 'templates', disciplineId ?? 'all'] as const,
  programs: () => ['coach', 'programs'] as const,
  program: (id: string) => ['coach', 'program', id] as const,
  invites: () => ['coach', 'invites'] as const,
};

const e = encodeURIComponent;

/* ---------- dashboard ---------- */
export const fetchDashboard = () => api<CoachDashboard>('/coach/dashboard');

/* ---------- classes ---------- */
export const fetchClasses = (all = false) => api<ClassDto[]>('/coach/classes', { query: { all: all || undefined } });
export const fetchClass = (id: string) => api<ClassDetail>(`/coach/classes/${e(id)}`);
export const createClass = (body: ClassInputBody) => api<ClassDetail>('/coach/classes', { method: 'POST', body });
export const updateClass = (id: string, body: Partial<ClassInputBody>) =>
  api<ClassDetail>(`/coach/classes/${e(id)}`, { method: 'PATCH', body });
export const archiveClass = (id: string) => api<void>(`/coach/classes/${e(id)}`, { method: 'DELETE' });
export const enrollStudents = (id: string, studentIds: string[]) =>
  api<ClassDetail>(`/coach/classes/${e(id)}/students`, { method: 'POST', body: { studentIds } });
export const unenrollStudent = (id: string, studentId: string) =>
  api<ClassDetail>(`/coach/classes/${e(id)}/students/${e(studentId)}`, { method: 'DELETE' });

/* ---------- sessions & attendance ---------- */
export const fetchDay = (date?: string) => api<{ date: string; items: AgendaItem[] }>('/coach/sessions', { query: { date } });
export const fetchSession = (id: string) => api<SessionDetail>(`/coach/sessions/${e(id)}`);
export const openSession = (classId: string, date: string) =>
  api<SessionDetail>(`/coach/classes/${e(classId)}/sessions`, { method: 'POST', body: { date } });
export const fetchClassSessions = (classId: string) => api<SessionDto[]>(`/coach/classes/${e(classId)}/sessions`);
export const recordAttendance = (id: string, records: { studentId: string; status: AttendanceStatus }[]) =>
  api<SessionDetail>(`/coach/sessions/${e(id)}/attendance`, { method: 'PUT', body: { records } });

/* ---------- students, progress, badges ---------- */
export const fetchStudents = () => api<StudentRow[]>('/coach/students');
/**
 * The coach registers one of their own students (approved at once; the student gets a sign-in SMS), or — for an
 * existing student account — sends an invitation (`invited: true`) the student must accept.
 */
export const addStudent = (body: { firstName: string; lastName: string; mobile: string; nationalId: string; birthDate: string }) =>
  api<{ id: string; name: string; created?: boolean; invited?: boolean }>('/coach/students', { method: 'POST', body });
/** «حذف از شاگردان»: ends the link and unenrolls the student from this coach's classes. */
export const removeStudent = (id: string) => api<void>(`/coach/students/${e(id)}`, { method: 'DELETE' });
export const fetchStudent = (id: string) => api<StudentDetail>(`/coach/students/${e(id)}`);
export const updateStudent = (id: string, body: { belt?: string; level?: string }) =>
  api<{ id: string; belt?: string; level?: string }>(`/coach/students/${e(id)}`, { method: 'PATCH', body });
export const fetchProgress = (id: string) => api<ProgressRecord[]>(`/coach/students/${e(id)}/progress`);
export const recordProgress = (id: string, body: { skillKey: string; skillName?: string; value: number; note?: string }) =>
  api<{ skill: ProgressRecord & { previous: number; delta: number }; badge: BadgeDto | null }>(
    `/coach/students/${e(id)}/progress`,
    { method: 'POST', body },
  );
export const awardBadge = (id: string, title: string) =>
  api<BadgeDto>(`/coach/students/${e(id)}/badges`, { method: 'POST', body: { title } });

/* ---------- programs ---------- */
export const fetchTemplates = (disciplineId?: string) => api<TemplateSummary[]>('/training/templates', { query: { disciplineId } });
export const fetchPrograms = () => api<ProgramSummary[]>('/coach/programs');
export const fetchProgram = (id: string) => api<ProgramDetail>(`/coach/programs/${e(id)}`);
export const createProgram = (body: ProgramCreateBody) => api<ProgramDetail>('/coach/programs', { method: 'POST', body });
export const updateProgram = (id: string, body: Partial<Extract<ProgramCreateBody, { weeks: number }>>) =>
  api<ProgramDetail>(`/coach/programs/${e(id)}`, { method: 'PATCH', body });
export const assignProgram = (id: string, body: { classIds?: string[]; studentIds?: string[] }) =>
  api<ProgramDetail>(`/coach/programs/${e(id)}/assign`, { method: 'POST', body });

/* ---------- club invites ---------- */
export const fetchInvites = () => api<ClubInvite[]>('/coach/club-invites');
export const acceptInvite = (clubId: string) => api<ClubInvite>(`/coach/club-invites/${e(clubId)}/accept`, { method: 'POST' });
export const declineInvite = (clubId: string) => api<void>(`/coach/club-invites/${e(clubId)}/decline`, { method: 'POST' });
