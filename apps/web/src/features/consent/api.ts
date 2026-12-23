import type { ConsentRequestDto, MyConsentDto } from '@seko/shared';
import { useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api';

export const consentKeys = { mine: ['consent', 'me'] as const, parent: ['parent', 'consents'] as const };

/** The signed-in person's age state and their own requests to a parent. */
export const useMyConsent = (enabled = true) =>
  useQuery({ queryKey: consentKeys.mine, queryFn: () => api<MyConsentDto>('/consent/me'), enabled, staleTime: 0 });
export const saveBirthDate = (birthDate: string) => api<MyConsentDto>('/consent/birth-date', { method: 'POST', body: { birthDate } });

export const useParentConsents = () =>
  useQuery({ queryKey: consentKeys.parent, queryFn: () => api<{ items: ConsentRequestDto[] }>('/parent/consents'), staleTime: 0, refetchInterval: 60_000 });
export const decideConsent = (id: string, approve: boolean) =>
  api<ConsentRequestDto>(`/parent/consents/${encodeURIComponent(id)}`, { method: 'POST', body: { approve } });
