import {
  CompetitionStatusLabels,
  type AthleteCardDto,
  type BracketDto,
  type BracketSummaryDto,
  type CardVerifyDto,
  type CategoryDto,
  type CompetitionCardDto,
  type CompetitionDto,
  type CompetitionFinanceDto,
  type CompetitionInput,
  type CompetitionPatch,
  type CompetitionStatus,
  type FinalStandingDto,
  type GenerateReportDto,
  type MatchDto,
  type MatchResultInput,
  type RefereeDto,
  type RegisterInput,
  type RegisterResultDto,
  type RegistrationDto,
} from '@seko/shared';
import { api } from '@/lib/api';

export type { AthleteCardDto, BracketDto, CardVerifyDto, CompetitionCardDto, CompetitionDto, FinalStandingDto, MatchDto, RegistrationDto, CompetitionStatus };

export interface Page<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
}
/** `MatchDto` plus the competition it belongs to (my-schedule, refereeing). */
export type CompetitionMatchDto = MatchDto & { competitionId: string; competitionTitle: string; categoryLabel: string };
export interface CompetitionListFilters {
  q?: string;
  sportId?: string;
  cityId?: string;
  status?: CompetitionStatus;
  open?: 'true';
  page?: number;
  pageSize?: number;
}

const e = encodeURIComponent;
type Q = Record<string, string | number | undefined>;

export const compKeys = {
  all: ['competitions'] as const,
  list: (f: CompetitionListFilters) => ['competitions', 'list', f] as const,
  detail: (id: string) => ['competitions', 'detail', id] as const,
  brackets: (id: string) => ['competitions', 'brackets', id] as const,
  standings: (id: string) => ['competitions', 'standings', id] as const,
  mine: ['competitions', 'registrations', 'mine'] as const,
  cards: ['competitions', 'cards'] as const,
  verify: (code: string) => ['competitions', 'verify', code] as const,
  manage: (status?: string) => ['competitions', 'manage', status ?? 'all'] as const,
  manageOne: (id: string) => ['competitions', 'manage', 'one', id] as const,
  regs: (id: string, status?: string) => ['competitions', 'manage', id, 'registrations', status ?? 'all'] as const,
  mBrackets: (id: string) => ['competitions', 'manage', id, 'brackets'] as const,
  preview: (id: string) => ['competitions', 'manage', id, 'preview'] as const,
  admin: (status?: string, q?: string) => ['competitions', 'admin', status ?? 'all', q ?? ''] as const,
};

// public
export const fetchCompetitions = (f: CompetitionListFilters) => api<Page<CompetitionCardDto>>('/competitions', { query: f as Q });
export const fetchCompetition = (id: string) => api<CompetitionDto>(`/competitions/${e(id)}`);
export const fetchCompetitionBrackets = (id: string) => api<BracketDto[]>(`/competitions/${e(id)}/brackets`);
export const fetchCompetitionStandings = (id: string) => api<FinalStandingDto[]>(`/competitions/${e(id)}/standings`);
export const verifyCard = (code: string) => api<CardVerifyDto>(`/public/competition-cards/${e(code)}`);

// athlete / parent
export const registerForCompetition = (id: string, body: RegisterInput) => api<RegisterResultDto>(`/competitions/${e(id)}/register`, { method: 'POST', body });
export const fetchMyRegistrations = () => api<RegistrationDto[]>('/competitions/registrations/mine');
export const payRegistration = (rid: string, payWith: 'wallet' | 'gateway') => api<RegisterResultDto>(`/competitions/registrations/${e(rid)}/pay`, { method: 'POST', body: { payWith } });
export const cancelMyRegistration = (rid: string) => api<RegistrationDto>(`/competitions/registrations/${e(rid)}/cancel`, { method: 'POST' });
export const fetchMyCards = () => api<AthleteCardDto[]>('/competitions/cards/mine');
export const fetchMySchedule = () => api<CompetitionMatchDto[]>('/competitions/my-schedule');

// referee
export const fetchRefereeing = () => api<CompetitionMatchDto[]>('/competitions/refereeing');
export const submitResult = (mid: string, body: MatchResultInput) => api<MatchDto>(`/competitions/matches/${e(mid)}/result`, { method: 'POST', body });
export const confirmMatch = (mid: string) => api<MatchDto>(`/competitions/matches/${e(mid)}/confirm`, { method: 'POST' });
export const correctMatch = (mid: string, body: MatchResultInput & { reason: string }) => api<MatchDto>(`/competitions/matches/${e(mid)}/correct`, { method: 'POST', body });

// organizer
const m = (id: string) => `/competitions/manage/${e(id)}`;
export const createCompetition = (body: CompetitionInput) => api<CompetitionDto>('/competitions/manage', { method: 'POST', body });
export const fetchManaged = (status?: string, page = 1) => api<Page<CompetitionDto>>('/competitions/manage', { query: { status, page, pageSize: 50 } });
export const fetchManagedOne = (id: string) => api<CompetitionDto>(m(id));
export const patchCompetition = (id: string, body: CompetitionPatch) => api<CompetitionDto>(m(id), { method: 'PATCH', body });
const act = (id: string, a: string, body?: unknown) => api<CompetitionDto>(`${m(id)}/${a}`, { method: 'POST', body });
export const submitCompetition = (id: string) => act(id, 'submit');
export const closeRegistration = (id: string) => act(id, 'close-registration');
export const startCompetition = (id: string) => act(id, 'start');
export const finishCompetition = (id: string) => act(id, 'finish');
export const publishResults = (id: string) => act(id, 'publish-results');
export const cancelCompetition = (id: string, reason: string) => act(id, 'cancel', { reason });
export const fetchRegistrations = (id: string, status?: string) => api<Page<RegistrationDto>>(`${m(id)}/registrations`, { query: { status, pageSize: 100 } });
export const weighIn = (id: string, rid: string, actualWeight: number) => api<RegistrationDto>(`${m(id)}/registrations/${e(rid)}/weigh-in`, { method: 'POST', body: { actualWeight } });
export const organizerCancelRegistration = (id: string, rid: string) => api<RegistrationDto>(`${m(id)}/registrations/${e(rid)}/cancel`, { method: 'POST' });
export const categorizeAll = (id: string) => api<{ assigned: number }>(`${m(id)}/categorize`, { method: 'POST' });
export const fetchCategories = (id: string) => api<CategoryDto[]>(`${m(id)}/categories`);
export const fetchPreview = (id: string) => api<BracketSummaryDto[]>(`${m(id)}/preview`);
export const generateBrackets = (id: string) => api<GenerateReportDto>(`${m(id)}/brackets/generate`, { method: 'POST' });
export const fetchManagedBrackets = (id: string) => api<BracketDto[]>(`${m(id)}/brackets`);
export const fetchManagedStandings = (id: string) => api<FinalStandingDto[]>(`${m(id)}/standings`);
export const fetchReferees = (id: string) => api<RefereeDto[]>(`${m(id)}/referees`);
export const addReferee = (id: string, mobile: string) => api<RefereeDto[]>(`${m(id)}/referees`, { method: 'POST', body: { mobile } });
export const removeReferee = (id: string, userId: string) => api<RefereeDto[]>(`${m(id)}/referees/${e(userId)}`, { method: 'DELETE' });
export const fetchFinance = (id: string) => api<CompetitionFinanceDto>(`${m(id)}/finance`);

// admin
export const fetchAdminCompetitions = (status?: string, q?: string, page = 1) => api<Page<CompetitionDto>>('/admin/competitions', { query: { status, q: q || undefined, page, pageSize: 50 } });
export const approveCompetition = (id: string) => api<CompetitionDto>(`/admin/competitions/${e(id)}/approve`, { method: 'POST' });
export const rejectCompetition = (id: string, reason: string) => api<CompetitionDto>(`/admin/competitions/${e(id)}/reject`, { method: 'POST', body: { reason } });

export const STATUS_TONE: Record<CompetitionStatus, 'success' | 'warning' | 'danger' | 'neutral'> = {
  draft: 'neutral',
  pending_approval: 'warning',
  rejected: 'danger',
  registration_open: 'success',
  registration_closed: 'warning',
  brackets_generated: 'success',
  in_progress: 'success',
  finished: 'neutral',
  cancelled: 'danger',
};
export const statusLabel = (s: CompetitionStatus) => CompetitionStatusLabels[s];

export const REG_STATUS_LABEL = { pending_payment: 'در انتظار پرداخت', registered: 'ثبت‌نام‌شده', cancelled: 'لغوشده', expired: 'منقضی‌شده' } as const;
export const PAY_STATUS_LABEL = { unpaid: 'پرداخت‌نشده', paid: 'پرداخت‌شده', refunded: 'بازپرداخت‌شده' } as const;
export const MATCH_STATUS_LABEL = { pending: 'در انتظار', ready: 'آماده', submitted: 'ثبت‌شده (تأیید نشده)', confirmed: 'تأییدشده', bye: 'BYE' } as const;

export { faIsoDate } from '@/features/bookings/api';
