import type { ChallengeDto, ChallengeInput, CoachAdDto, CoachAdInput } from '@seko/shared';
import { api } from '@/lib/api';

export const engagementKeys = {
  challenges: ['challenges'] as const,
  adminChallenges: ['challenges', 'admin'] as const,
  myAd: ['coach-ad', 'mine'] as const,
  coachAds: ['coach-ad', 'my-coaches'] as const,
  adminAds: ['coach-ad', 'admin'] as const,
};

export const fetchChallenges = () => api<{ items: ChallengeDto[] }>('/challenges');
export const joinChallenge = (id: string) => api<ChallengeDto>(`/challenges/${id}/join`, { method: 'POST' });
export const checkInChallenge = (id: string) => api<ChallengeDto>(`/challenges/${id}/check-in`, { method: 'POST' });
export const fetchAdminChallenges = () => api<{ items: ChallengeDto[] }>('/admin/challenges');
export const createChallenge = (body: ChallengeInput) => api<ChallengeDto>('/admin/challenges', { method: 'POST', body });
export const setChallengeActive = (id: string, active: boolean) => api<ChallengeDto>(`/admin/challenges/${id}`, { method: 'PATCH', body: { active } });

export const fetchMyAd = () => api<{ ad: CoachAdDto | null }>('/coach/ad');
export const saveMyAd = (body: CoachAdInput) => api<{ ad: CoachAdDto }>('/coach/ad', { method: 'PUT', body });
export const fetchCoachAds = () => api<{ items: CoachAdDto[] }>('/ads/my-coaches');
export const fetchAdminAds = () => api<{ items: CoachAdDto[] }>('/admin/coach-ads');
export const blockAd = (id: string, blocked: boolean) => api<CoachAdDto>(`/admin/coach-ads/${id}`, { method: 'PATCH', body: { blocked } });
