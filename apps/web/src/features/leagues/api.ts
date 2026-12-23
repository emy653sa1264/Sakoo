import type { LeagueDto, LeagueInput, LeaguePendingDto } from '@seko/shared';
import { api } from '@/lib/api';

export const leagueKeys = { mine: ['leagues', 'mine'] as const, pending: (as: 'coach' | 'parent') => ['leagues', 'pending', as] as const, admin: ['leagues', 'admin'] as const };
export const fetchLeagues = () => api<{ items: LeagueDto[] }>('/leagues');
export const joinLeague = (id: string) => api<LeagueDto>(`/leagues/${id}/join`, { method: 'POST' });
export const fetchPendingMissions = (as: 'coach' | 'parent') => api<{ items: LeaguePendingDto[] }>(`/${as}/leagues`);
export const approveMission = (as: 'coach' | 'parent', p: LeaguePendingDto) => api(`/${as}/leagues/approve`, { method: 'POST', body: { entryId: p.entryId, stage: p.stage, mission: p.mission } });
export const fetchAdminLeagues = () => api<{ items: LeagueDto[] }>('/admin/leagues');
export const createLeague = (body: LeagueInput) => api<LeagueDto>('/admin/leagues', { method: 'POST', body });
export const setLeagueActive = (id: string, active: boolean) => api<LeagueDto>(`/admin/leagues/${id}`, { method: 'PATCH', body: { active } });
