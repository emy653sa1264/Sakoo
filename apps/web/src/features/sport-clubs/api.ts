import { useQuery } from '@tanstack/react-query';
import { api, ApiError } from '@/lib/api';
import type { NamedItem } from '@/lib/queries';

/** Mirrors `SportClubsService.profileDto` (apps/api/src/sport-clubs/sport-clubs.service.ts). */
export interface SportClubProfile {
  id: string;
  name: string;
  provinceId: string;
  provinceName?: string;
  cityId: string;
  cityName?: string;
  address?: string;
  phone?: string;
  disciplines: NamedItem[];
  description?: string;
  coachCount: number;
  studentCount: number;
}

export interface SportClubProfileInput {
  name: string;
  provinceId: string;
  cityId: string;
  address?: string;
  phone?: string;
  disciplines: string[];
  description?: string;
}

export interface ClubCoach {
  id: string;
  name: string;
  coachCode?: string;
  disciplines: NamedItem[];
  status: 'active' | 'pending';
  studentCount: number;
}

export interface ClubStudent {
  id: string;
  name: string;
  coachId: string;
  coachName: string;
  since?: string;
}

export interface OrgSummary {
  organizationName: string;
  provinceId: string;
  provinceName: string;
  clubCount: number;
  coachCount: number;
  studentCount: number;
}

export type OrgClub = SportClubProfile & { managerName?: string };
export type OrgClubDetail = SportClubProfile & {
  coaches: { name: string; coachCode?: string; disciplines: NamedItem[]; studentCount: number }[];
};

export const sportKeys = {
  profile: ['club', 'profile'] as const,
  coaches: ['club', 'coaches'] as const,
  students: (q: { coachId?: string; q?: string }) => ['club', 'students', q] as const,
  orgSummary: ['org', 'summary'] as const,
  orgClubs: (q: { cityId?: string; q?: string }) => ['org', 'clubs', q] as const,
  orgClub: (id: string) => ['org', 'club', id] as const,
};

/** The manager's club, or null before the first save (404 CLUB_PROFILE_NOT_FOUND). */
export async function fetchClubProfile(): Promise<SportClubProfile | null> {
  try {
    return await api<SportClubProfile>('/club/profile');
  } catch (e) {
    if (e instanceof ApiError && e.code === 'CLUB_PROFILE_NOT_FOUND') return null;
    throw e;
  }
}
export const saveClubProfile = (body: SportClubProfileInput) => api<SportClubProfile>('/club/profile', { method: 'PUT', body });
export const fetchClubCoaches = () => api<ClubCoach[]>('/club/coaches');
export const inviteClubCoach = (coachCode: string) => api<ClubCoach>('/club/coaches', { method: 'POST', body: { coachCode } });
export const removeClubCoach = (coachId: string) => api<void>(`/club/coaches/${encodeURIComponent(coachId)}`, { method: 'DELETE' });
export const fetchClubStudents = (q: { coachId?: string; q?: string }) => api<ClubStudent[]>('/club/students', { query: q });

export const fetchOrgSummary = () => api<OrgSummary>('/org/summary');
export const fetchOrgClubs = (q: { cityId?: string; q?: string }) => api<OrgClub[]>('/org/clubs', { query: q });
export const fetchOrgClub = (id: string) => api<OrgClubDetail>(`/org/clubs/${encodeURIComponent(id)}`);

export const useClubProfile = () => useQuery({ queryKey: sportKeys.profile, queryFn: fetchClubProfile });
export const useClubCoaches = (enabled = true) => useQuery({ queryKey: sportKeys.coaches, queryFn: fetchClubCoaches, enabled });
