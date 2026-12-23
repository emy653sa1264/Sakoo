import type { AdminGameDto, GameBoardDto, GameBoardQuery, GameDto, GameLogInput, GameMissionInput } from '@seko/shared';
import { api } from '@/lib/api';

export const gameKeys = {
  all: ['game'] as const,
  me: ['game', 'me'] as const,
  board: (q: GameBoardQuery) => ['game', 'board', q] as const,
  admin: ['game', 'admin'] as const,
};
export const fetchGame = () => api<GameDto>('/game/me');
export const logActivity = (body: GameLogInput) => api<GameDto>('/game/log', { method: 'POST', body });
export const fetchBoard = (q: GameBoardQuery) => api<GameBoardDto>('/game/leaderboard', { query: { ...q } });
export const fetchAdminGame = () => api<AdminGameDto>('/admin/game');
export const createMission = (body: GameMissionInput) => api<AdminGameDto>('/admin/game/missions', { method: 'POST', body });
export const setMissionActive = (id: string, active: boolean) => api<AdminGameDto>(`/admin/game/missions/${id}`, { method: 'PATCH', body: { active } });
