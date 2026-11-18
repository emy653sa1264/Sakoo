import type { AnalyticsQuery, FinancialAnalyticsDto, MarketingAnalyticsDto } from '@seko/shared';
import { api, buildUrl, getAccessToken } from '@/lib/api';

export type { FinancialAnalyticsDto, MarketingAnalyticsDto };
export type AnalyticsFilters = Partial<Omit<AnalyticsQuery, 'granularity'>>;

export const analyticsKeys = {
  financial: (q: object) => ['analytics', 'financial', q] as const,
  marketing: (q: object) => ['analytics', 'marketing', q] as const,
};

const clean = (q: AnalyticsFilters) => Object.fromEntries(Object.entries(q).filter(([, v]) => v)) as Record<string, string>;

export const fetchFinancial = (q: AnalyticsFilters) => api<FinancialAnalyticsDto>('/admin/analytics/financial', { query: clean(q) });
export const fetchMarketing = (q: AnalyticsFilters) => api<MarketingAnalyticsDto>('/admin/analytics/marketing', { query: clean(q) });

/** Downloads an export with the bearer token (a plain link could not send it) and saves it through a temporary anchor. */
export async function downloadExport(kind: 'financial' | 'marketing', ext: 'xlsx' | 'pdf', q: AnalyticsFilters): Promise<void> {
  const path = `/admin/analytics/${kind}/export.${ext}`;
  const token = getAccessToken();
  let res: Response;
  try {
    res = await fetch(buildUrl(path, clean(q)), { credentials: 'include', headers: token ? { Authorization: `Bearer ${token}` } : {} });
  } catch {
    throw new Error('اتصال برقرار نشد. اینترنت را بررسی کنید.');
  }
  if (!res.ok) throw new Error('ساخت فایل خروجی ممکن نشد.');
  const name = /filename="([^"]+)"/.exec(res.headers.get('Content-Disposition') ?? '')?.[1] ?? `seko-${kind}.${ext}`;
  const url = URL.createObjectURL(await res.blob());
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}
