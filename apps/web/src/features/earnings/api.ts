import type { CommissionHistoryItem, CommissionOverrideScope, CommissionPlatformInput, CommissionSettingsDto, EarningStatus, EarningsOverviewDto, MyEarningsDto } from '@seko/shared';
import { api } from '@/lib/api';

export type { CommissionHistoryItem, CommissionSettingsDto, EarningsOverviewDto, MyEarningsDto };

export const earningKeys = {
  mine: (q: object) => ['earnings', 'mine', q] as const,
  commission: ['earnings', 'commission'] as const,
  history: ['earnings', 'history'] as const,
  overview: (q: object) => ['earnings', 'overview', q] as const,
  all: ['earnings'] as const,
};

type Range = { from?: string; to?: string };

export const fetchMyEarnings = (q: Range & { page: number; pageSize: number }) => api<MyEarningsDto>('/earnings/mine', { query: q });
export const fetchCommission = () => api<CommissionSettingsDto>('/admin/commission');
export const setCommission = (body: CommissionPlatformInput) => api<CommissionSettingsDto>('/admin/commission', { method: 'PATCH', body });
export const setCommissionOverride = (scope: CommissionOverrideScope, id: string, percent: number) =>
  api<CommissionSettingsDto>(`/admin/commission/overrides/${scope}/${encodeURIComponent(id)}`, { method: 'PUT', body: { percent } });
export const clearCommissionOverride = (scope: CommissionOverrideScope, id: string) =>
  api<CommissionSettingsDto>(`/admin/commission/overrides/${scope}/${encodeURIComponent(id)}`, { method: 'DELETE' });
export const fetchCommissionHistory = () => api<CommissionHistoryItem[]>('/admin/commission/history');
export const fetchEarningsOverview = (q: Range) => api<EarningsOverviewDto>('/admin/earnings/overview', { query: q });

export const EARNING_STATUS_LABEL: Record<EarningStatus, string> = { pending: 'در انتظار پایان جلسه', settled: 'واریز شد', void: 'ابطال شد' };
export const BASIS_LABEL = { final_price: 'قیمت نهایی بعد از تخفیف', original_price: 'قیمت اصلی' } as const;
