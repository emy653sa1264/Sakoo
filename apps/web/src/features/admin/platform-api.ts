import { toAsciiDigits, type ApplicantRole, type CoachShareKind, type CoachShareRule, type RevenueBeneficiaryKind,type RegistrationStatus, type Role, type WalletEntryKind } from '@seko/shared';
import { api } from '@/lib/api';

/* ---------- users ---------- */

export interface AdminUserRow {
  id: string;
  mobile: string;
  name?: string;
  roles: { role: Role; status: RegistrationStatus; coachCode?: string }[];
  activeRole?: Role;
  suspended: boolean;
  suspendedAt?: string;
  suspendReason?: string;
  lastLoginAt?: string;
  createdAt: string;
}

export interface AdminUserDetail extends AdminUserRow {
  nationalId?: string;
  birthDate?: string;
  walletBalance: number;
  registrations: { id: string; role: ApplicantRole; status: RegistrationStatus; trackingCode: string; submittedAt: string; decidedAt?: string }[];
  recentTransactions: { id: string; amount: number; kind: WalletEntryKind; description: string; createdAt: string }[];
  recentOrders: { id: string; number: string; total: number; status: string; createdAt: string }[];
}

export type UserStatusFilter = 'active' | 'suspended';
export interface UserFilters {
  q?: string;
  role?: Role;
  status?: UserStatusFilter;
  page: number;
}

export const setUserBirthDate = (id: string, birthDate: string) =>
  api<{ birthDate: string }>(`/admin/users/${encodeURIComponent(id)}/birth-date`, { method: 'PATCH', body: { birthDate } });

export const USERS_PAGE_SIZE = 20;

export interface UserList {
  items: AdminUserRow[];
  total: number;
  page: number;
  limit: number;
}

export const platformKeys = {
  users: (f: UserFilters) => ['admin', 'users', 'list', f] as const,
  user: (id: string) => ['admin', 'users', 'detail', id] as const,
  reports: (months: number) => ['admin', 'reports', months] as const,
  settings: () => ['admin', 'settings'] as const,
};

export const fetchUsers = (f: UserFilters) =>
  api<UserList>('/admin/users', { query: { ...f, q: f.q ? toAsciiDigits(f.q) : undefined, limit: USERS_PAGE_SIZE } });
export const fetchUser = (id: string) => api<AdminUserDetail>(`/admin/users/${id}`);
export const setUserSuspended = (id: string, suspended: boolean, reason?: string) =>
  api<AdminUserRow>(`/admin/users/${id}/status`, { method: 'PATCH', body: { suspended, ...(reason ? { reason } : {}) } });

/* ---------- reports ---------- */

export interface Amount {
  count: number;
  amount: number;
}

export interface ReportPoint {
  key: string;
  year: number;
  month: number;
  label: string;
  registrations: number;
  newUsers: number;
  tuition: number;
  shop: number;
  topups: number;
  withdrawalsPaid: number;
  memberships: number;
  certificates: number;
}

export interface PlatformReport {
  from: string;
  to: string;
  totals: {
    registrations: {
      total: number;
      byRole: Partial<Record<ApplicantRole, number>>;
      byStatus: Partial<Record<RegistrationStatus, number>>;
      byRoleStatus: Partial<Record<ApplicantRole, Partial<Record<RegistrationStatus, number>>>>;
    };
    newUsers: number;
    activeUsers: number;
    tuition: Amount;
    shop: Amount;
    topups: Amount;
    withdrawalsRequested: Amount;
    withdrawalsPaid: Amount;
    memberships: number;
    certificates: number;
  };
  series: ReportPoint[];
}

export const fetchReport = (months: number) => api<PlatformReport>('/admin/reports', { query: { months } });

/* ---------- settings ---------- */

export interface PlatformSettings {
  withdrawalMin: number;
  tuitionDueDay: number;
  registrationOpen: Record<ApplicantRole, boolean>;
  supportPhone: string;
  /** Whole percent SEKO keeps of each settled seller sale (0–50). */
  sellerCommissionPercent: number;
  /** Coach revenue share per purchase kind. */
  coachShare: Record<CoachShareKind, CoachShareRule>;
  revenue: import('@seko/shared').RevenueSettings;
  gamePoints: import('@seko/shared').GamePoints;
  updatedAt?: string;
}

export type SettingsPatch = Partial<Omit<PlatformSettings, 'updatedAt' | 'registrationOpen' | 'coachShare'>> & {
  coachShare?: Partial<Record<CoachShareKind, CoachShareRule>>;
  registrationOpen?: Partial<Record<ApplicantRole, boolean>>;
};

export const fetchSettings = () => api<PlatformSettings>('/admin/settings');
export const saveSettings = (body: SettingsPatch) => api<PlatformSettings>('/admin/settings', { method: 'PATCH', body });

/* ---------- revenue-share beneficiaries ---------- */

export interface RevenueBeneficiary {
  id: string;
  name: string;
  kind: RevenueBeneficiaryKind;
  active: boolean;
  rules: Partial<Record<CoachShareKind, CoachShareRule>>;
  userId: string;
  user?: { mobile: string; name?: string };
  /** The beneficiary wallet's balance (read-only for the admin). */
  balance: number;
}

export type RevenueBeneficiaryBody = Omit<RevenueBeneficiary, 'id' | 'userId' | 'user' | 'balance'> & { mobile: string };

export const revenueShareKeys = { list: () => ['admin', 'revenue-shares'] as const };

export const fetchRevenueShares = () => api<{ items: RevenueBeneficiary[] }>('/admin/revenue-shares');
export const createRevenueShare = (body: RevenueBeneficiaryBody) => api<RevenueBeneficiary>('/admin/revenue-shares', { method: 'POST', body });
export const updateRevenueShare = (id: string, body: RevenueBeneficiaryBody) => api<RevenueBeneficiary>(`/admin/revenue-shares/${id}`, { method: 'PATCH', body });
export const deleteRevenueShare = (id: string) => api<{ ok: true }>(`/admin/revenue-shares/${id}`, { method: 'DELETE' });
