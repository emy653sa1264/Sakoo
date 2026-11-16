import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api';
import type {
  AttendanceDto,
  BadgesDto,
  ChildDashboard,
  ChildSummary,
  CoachInfo,
  LinkCode,
  SkillProgressDto,
  StudentDashboard,
  StudentProgram,
} from './types';

/** Student self-service + parent views (apps/api/src/training/family.controller.ts). */
export const familyKeys = {
  student: (part: 'dashboard' | 'coach' | 'attendance' | 'program' | 'progress' | 'badges') => ['student', part] as const,
  children: ['parent', 'children'] as const,
  child: (id: string, part: 'dashboard' | 'attendance' | 'progress' | 'badges' | 'program') => ['parent', 'children', id, part] as const,
};

/* ---------- student ---------- */

export const fetchStudentDashboard = () => api<StudentDashboard>('/student/dashboard');
export const fetchStudentCoach = () => api<CoachInfo | null>('/student/coach');
export const fetchStudentAttendance = () => api<AttendanceDto>('/student/attendance');
export const fetchStudentPrograms = () => api<StudentProgram[]>('/student/program');
export const fetchStudentProgress = () => api<SkillProgressDto[]>('/student/progress');
export const fetchStudentBadges = () => api<BadgesDto>('/student/badges');
export const issueLinkCode = () => api<LinkCode>('/student/parent-link-code', { method: 'POST' });

export const useStudentDashboard = () => useQuery({ queryKey: familyKeys.student('dashboard'), queryFn: fetchStudentDashboard });
export const useStudentCoach = () => useQuery({ queryKey: familyKeys.student('coach'), queryFn: fetchStudentCoach });
export const useStudentAttendance = () => useQuery({ queryKey: familyKeys.student('attendance'), queryFn: fetchStudentAttendance });
export const useStudentPrograms = () => useQuery({ queryKey: familyKeys.student('program'), queryFn: fetchStudentPrograms });
export const useStudentProgress = () => useQuery({ queryKey: familyKeys.student('progress'), queryFn: fetchStudentProgress });
export const useStudentBadges = () => useQuery({ queryKey: familyKeys.student('badges'), queryFn: fetchStudentBadges });
export const useIssueLinkCode = () => useMutation({ mutationFn: issueLinkCode });

/* ---------- parent ---------- */

const child = (id: string) => `/parent/children/${encodeURIComponent(id)}`;

export const fetchChildren = () => api<ChildSummary[]>('/parent/children');
export const linkChild = (code: string) => api<ChildSummary>('/parent/children', { method: 'POST', body: { code } });
export const fetchChildDashboard = (id: string) => api<ChildDashboard>(`${child(id)}/dashboard`);
export const fetchChildAttendance = (id: string) => api<AttendanceDto>(`${child(id)}/attendance`);
export const fetchChildProgress = (id: string) => api<SkillProgressDto[]>(`${child(id)}/progress`);
export const fetchChildBadges = (id: string) => api<BadgesDto>(`${child(id)}/badges`);

/**
 * MOCK — the API has no parent view of a child's training program yet
 * (needed: `GET /parent/children/:id/program` returning `StudentProgram[]`, like `GET /student/program`).
 * Returns null so the UI shows an honest empty state instead of invented data.
 */
export async function fetchChildProgram(_id: string): Promise<StudentProgram[] | null> {
  return null;
}

export const useChildren = () => useQuery({ queryKey: familyKeys.children, queryFn: fetchChildren });
const byChild = <T,>(id: string | undefined, part: Parameters<typeof familyKeys.child>[1], fn: (id: string) => Promise<T>) => ({
  queryKey: familyKeys.child(id ?? '', part),
  queryFn: () => fn(id!),
  enabled: !!id,
});
export const useChildDashboard = (id?: string) => useQuery(byChild(id, 'dashboard', fetchChildDashboard));
export const useChildAttendance = (id?: string) => useQuery(byChild(id, 'attendance', fetchChildAttendance));
export const useChildProgress = (id?: string) => useQuery(byChild(id, 'progress', fetchChildProgress));
export const useChildBadges = (id?: string) => useQuery(byChild(id, 'badges', fetchChildBadges));
export const useChildProgram = (id?: string) => useQuery(byChild(id, 'program', fetchChildProgram));

export function useLinkChild() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: linkChild,
    onSuccess: () => qc.invalidateQueries({ queryKey: familyKeys.children }),
  });
}
