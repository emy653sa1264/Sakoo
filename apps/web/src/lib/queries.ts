import type { ApplicantRole, ApplicationItemKey, RegistrationStatus } from '@seko/shared';
import { useQuery } from '@tanstack/react-query';
import { api } from './api';

export interface NamedItem {
  id: string;
  name: string;
}

export interface ApplicationItemDto {
  key: ApplicationItemKey;
  status: 'ok' | 'rejected' | 'pending';
  note?: string;
}

/** Mirrors `toApplicationDto` (apps/api/src/registrations/registrations.service.ts). */
export interface ApplicationDto {
  id: string;
  role: ApplicantRole;
  status: RegistrationStatus;
  trackingCode: string;
  data: Record<string, unknown>;
  items: ApplicationItemDto[];
  adminMessage?: string;
  history: { status: RegistrationStatus; at: string; note?: string }[];
  submittedAt: string;
  decidedAt?: string;
}

/** GET /coaches/search row. */
export interface CoachHit {
  userId: string;
  name: string;
  coachCode: string;
  disciplines: string[];
  city: string;
  photoFileId: string;
  verified: boolean;
}

const DAY = 24 * 3600 * 1000;

export const qk = {
  provinces: ['reference', 'provinces'] as const,
  cities: (provinceId: string) => ['reference', 'cities', provinceId] as const,
  disciplines: ['reference', 'disciplines'] as const,
  myApplications: ['registrations', 'mine'] as const,
  myIdentity: ['registrations', 'identity'] as const,
};

export const useProvinces = () =>
  useQuery({ queryKey: qk.provinces, queryFn: () => api<NamedItem[]>('/reference/provinces'), staleTime: DAY });

export const useCities = (provinceId: string | undefined) =>
  useQuery({
    queryKey: qk.cities(provinceId ?? ''),
    queryFn: () => api<NamedItem[]>(`/reference/provinces/${encodeURIComponent(provinceId!)}/cities`),
    enabled: !!provinceId,
    staleTime: DAY,
  });

export const useDisciplines = () =>
  useQuery({ queryKey: qk.disciplines, queryFn: () => api<NamedItem[]>('/reference/disciplines'), staleTime: DAY });

/** The signed-in user's own name and national id; `locked` once an admin verified them (they cannot change). */
export interface MyIdentity {
  firstName?: string;
  lastName?: string;
  nationalId?: string;
  birthDate?: string;
  locked: boolean;
}
export const useMyIdentity = () =>
  useQuery({ queryKey: qk.myIdentity, queryFn: () => api<MyIdentity>('/registrations/identity'), retry: false });

export const useMyApplications = () =>
  useQuery({ queryKey: qk.myApplications, queryFn: () => api<ApplicationDto[]>('/registrations/mine') });

export interface CoachSearchParams {
  q?: string;
  disciplineId?: string;
  provinceId?: string;
}

export const useCoachSearch = (params: CoachSearchParams, enabled: boolean) =>
  useQuery({
    queryKey: ['coaches', 'search', params],
    queryFn: ({ signal }) => api<CoachHit[]>('/coaches/search', { query: { ...params }, signal }),
    enabled,
  });

/** Name lookup helper for reference lists. */
export const nameOf = (list: NamedItem[] | undefined, id: unknown) => list?.find((i) => i.id === id)?.name ?? '';
