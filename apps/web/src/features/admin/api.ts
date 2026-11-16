import type { ApplicationItemKey } from '@seko/shared';
import { api, ApiError, buildUrl, getAccessToken, NETWORK_MESSAGE, refreshSession } from '@/lib/api';
import type {
  NamedItem,
  QueueFilters,
  RegistrationDetail,
  RegistrationList,
  RegistrationRow,
  RegistrationStats,
  VideoQueueStats,
} from './types';

export const PAGE_SIZE = 20;
const BASE = '/admin/registrations';

export const adminKeys = {
  all: ['admin'] as const,
  stats: () => ['admin', 'registrations', 'stats'] as const,
  list: (f: QueueFilters) => ['admin', 'registrations', 'list', f] as const,
  detail: (id: string) => ['admin', 'registrations', 'detail', id] as const,
  registrations: () => ['admin', 'registrations'] as const,
};

export const fetchStats = () => api<RegistrationStats>(`${BASE}/stats`);

export const fetchRegistrations = (f: QueueFilters, limit = PAGE_SIZE) =>
  api<RegistrationList>(BASE, { query: { ...f, limit } });

/** Every row matching the filters (ignores `page`), for export. Capped at 5 000 rows. */
export async function fetchAllRegistrations(f: QueueFilters): Promise<RegistrationRow[]> {
  const out: RegistrationRow[] = [];
  for (let page = 1; page <= 50; page++) {
    const res = await fetchRegistrations({ ...f, page }, 100);
    out.push(...res.items);
    if (res.items.length < 100 || out.length >= res.total) break;
  }
  return out;
}

export const fetchRegistration = (id: string) => api<RegistrationDetail>(`${BASE}/${id}`);

export const approveRegistration = (id: string) => api<{ id: string }>(`${BASE}/${id}/approve`, { method: 'POST' });

export const rejectRegistration = (id: string, message: string) =>
  api<{ id: string }>(`${BASE}/${id}/reject`, { method: 'POST', body: { message } });

export const requestCorrection = (id: string, message: string, items: { key: ApplicationItemKey; note?: string }[]) =>
  api<{ id: string }>(`${BASE}/${id}/request-correction`, { method: 'POST', body: { message, items } });

export const fetchProvinces = () => api<NamedItem[]>('/reference/provinces');
export const fetchDisciplines = () => api<NamedItem[]>('/reference/disciplines');

/**
 * Club-180 videos waiting for review (board 06 KPI card 4), from the pro-clubs admin memberships list.
 * The list is sorted by updatedAt ascending, so the first item is the oldest submission.
 */
export async function fetchVideoQueueStats(): Promise<VideoQueueStats> {
  const res = await api<{ items: { video?: { submittedAt: string }; updatedAt: string }[]; total: number }>(
    '/admin/club-memberships?status=under_review&limit=1',
  );
  const first = res.items[0];
  return { queued: res.total, oldestAt: first ? (first.video?.submittedAt ?? first.updatedAt) : null };
}

/* ---------- authenticated file download ---------- */

async function getFile(id: string): Promise<Response> {
  const headers = new Headers();
  const token = getAccessToken();
  if (token) headers.set('Authorization', `Bearer ${token}`);
  try {
    return await fetch(buildUrl(`/files/${id}`), { headers, credentials: 'include' });
  } catch {
    throw new ApiError(0, 'NETWORK', NETWORK_MESSAGE);
  }
}

/**
 * Downloads a private stored file as a Blob. `<img src=fileUrl()>` cannot carry the bearer token,
 * so the admin document viewer goes through here (refreshes once on 401, like `api()`).
 */
export async function fetchFileBlob(id: string): Promise<Blob> {
  let res = await getFile(id);
  if (res.status === 401 && (await refreshSession())) res = await getFile(id);
  if (!res.ok) {
    let code = `HTTP_${res.status}`;
    let message = 'دریافت فایل ممکن نشد.';
    try {
      const b = (await res.json()) as { code?: string; message?: string };
      code = b.code ?? code;
      message = b.message ?? message;
    } catch {
      /* not JSON */
    }
    throw new ApiError(res.status, code, message);
  }
  return res.blob();
}
