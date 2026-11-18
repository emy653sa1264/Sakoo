import type { SpaceCard, SpaceDto, SpaceInput, SpacePatch, SpaceSearchQuery, SpaceStatus } from '@seko/shared';
import { api } from '@/lib/api';

export type { SpaceCard, SpaceDto, SpaceInput, SpaceSearchQuery };

export interface SpacePage<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
}
export interface AdminSpacePage extends SpacePage<SpaceDto> {
  pendingCount: number;
}

/** Weekday labels; day 0 = Saturday. */
export const DAY_NAMES = ['شنبه', 'یکشنبه', 'دوشنبه', 'سه‌شنبه', 'چهارشنبه', 'پنجشنبه', 'جمعه'] as const;
export const PRICING_LABEL = { hourly: 'ساعت', session: 'جلسه' } as const;

export const spaceKeys = {
  list: (q: Partial<SpaceSearchQuery>) => ['spaces', 'list', q] as const,
  detail: (id: string) => ['spaces', 'detail', id] as const,
  mine: ['spaces', 'mine'] as const,
  mineOne: (id: string) => ['spaces', 'mine', id] as const,
  admin: (status?: string, q?: string) => ['spaces', 'admin', status ?? 'all', q ?? ''] as const,
  adminAll: ['spaces', 'admin'] as const,
};

export const fetchSpaces = (q: Partial<SpaceSearchQuery>) => api<SpacePage<SpaceCard>>('/spaces', { query: q as Record<string, string | number | undefined> });
export const fetchSpace = (id: string) => api<SpaceDto>(`/spaces/${encodeURIComponent(id)}`);

export const fetchMySpaces = () => api<SpaceDto[]>('/spaces/mine');
export const fetchMySpace = (id: string) => api<SpaceDto>(`/spaces/mine/${encodeURIComponent(id)}`);
export const createSpace = (body: SpaceInput) => api<SpaceDto>('/spaces/mine', { method: 'POST', body });
export const updateSpace = (id: string, body: SpacePatch) => api<SpaceDto>(`/spaces/mine/${encodeURIComponent(id)}`, { method: 'PATCH', body });
export const toggleMySpace = (id: string, active: boolean) => api<SpaceDto>(`/spaces/mine/${encodeURIComponent(id)}/active`, { method: 'POST', body: { active } });

export const fetchAdminSpaces = (status?: SpaceStatus, q?: string, page = 1) =>
  api<AdminSpacePage>('/admin/spaces', { query: { status, q: q || undefined, page, pageSize: 20 } });
export const approveSpace = (id: string) => api<SpaceDto>(`/admin/spaces/${encodeURIComponent(id)}/approve`, { method: 'POST' });
export const rejectSpace = (id: string, reason: string) => api<SpaceDto>(`/admin/spaces/${encodeURIComponent(id)}/reject`, { method: 'POST', body: { reason } });
export const adminToggleSpace = (id: string, active: boolean) => api<SpaceDto>(`/admin/spaces/${encodeURIComponent(id)}/active`, { method: 'POST', body: { active } });

/** File id from a `/public/files/:id` url (the shared image tile takes ids). */
export const fileIdOf = (url?: string) => url?.split('/').pop();

export const fetchAdminSpace = (id: string) => api<SpaceDto>(`/admin/spaces/${encodeURIComponent(id)}`);
export const adminUpdateSpace = (id: string, body: SpacePatch) => api<SpaceDto>(`/admin/spaces/${encodeURIComponent(id)}`, { method: 'PATCH', body });

export const STATUS_LABEL: Record<SpaceStatus, string> = {
  pending: 'در انتظار تأیید',
  approved: 'تأییدشده',
  rejected: 'ردشده',
  published: 'منتشرشده',
  inactive: 'غیرفعال',
};
export const STATUS_TONE: Record<SpaceStatus, 'warning' | 'success' | 'danger' | 'neutral'> = {
  pending: 'warning',
  approved: 'success',
  rejected: 'danger',
  published: 'success',
  inactive: 'neutral',
};
