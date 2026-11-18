import type { CertificateTemplateInput, CertificateTemplatePatch, ClubStatus, ProClubInput } from '@seko/shared';
import { useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api';
import type {
  AdminProClub,
  Certificate,
  CertificateTemplate,
  EvalDecision,
  Judge,
  Membership,
  MembershipDetail,
  MembershipList,
  MembershipOrNone,
  PaymentStart,
  ProClub,
  ReviewScores,
  VerifyResult,
} from './types';

const enc = encodeURIComponent;
const club = (slug: string) => `/professional-clubs/${enc(slug)}`;

export const clubKeys = {
  list: ['pro-clubs'] as const,
  one: (slug: string) => ['pro-clubs', slug] as const,
  membership: (slug: string) => ['pro-clubs', slug, 'membership'] as const,
  myCertificates: ['certificates', 'mine'] as const,
  certificate: (code: string) => ['certificates', code] as const,
  verify: (code: string) => ['verify', code] as const,
  adminList: (status: string, page: number) => ['admin', 'club-memberships', status, page] as const,
  adminDetail: (id: string) => ['admin', 'club-memberships', 'detail', id] as const,
  admin: ['admin', 'club-memberships'] as const,
  /** Every club, drafts included (management screen). */
  adminClubs: ['admin', 'pro-clubs'] as const,
  templates: ['admin', 'certificate-templates'] as const,
};

/* ---------- public + member ---------- */

export const fetchClubs = () => api<ProClub[]>('/professional-clubs');
export const fetchClub = (slug: string) => api<ProClub>(club(slug));
export const fetchMembership = (slug: string) => api<MembershipOrNone>(`${club(slug)}/membership`);

export const joinClub = (slug: string, body: { disciplineId: string; firstName?: string; lastName?: string }) =>
  api<Membership>(`${club(slug)}/membership`, { method: 'POST', body });

export const startClubPayment = (slug: string) => api<PaymentStart>(`${club(slug)}/membership/payment`, { method: 'POST' });

export const verifyClubPayment = (slug: string, trackId: string) =>
  api<Membership>(`${club(slug)}/membership/payment/verify`, { method: 'POST', body: { trackId } });

export const submitClubVideo = (slug: string, fileId: string) =>
  api<Membership>(`${club(slug)}/membership/video`, { method: 'POST', body: { fileId } });

export const fileAppeal = (slug: string, reason: string) =>
  api<Membership>(`${club(slug)}/membership/appeal`, { method: 'POST', body: { reason } });

export const fetchMyCertificates = () => api<Certificate[]>('/me/certificates');
export const fetchCertificate = (code: string) => api<Certificate>(`/certificates/${enc(code)}`);
/** Public; no sign-in. */
export const verifyCertificate = (code: string) => api<VerifyResult>(`/verify/${enc(code)}`);

export const useClubs = () => useQuery({ queryKey: clubKeys.list, queryFn: fetchClubs, staleTime: 60_000 });
export const useClub = (slug: string) => useQuery({ queryKey: clubKeys.one(slug), queryFn: () => fetchClub(slug), staleTime: 60_000 });
export const useMembership = (slug: string, enabled = true) =>
  useQuery({ queryKey: clubKeys.membership(slug), queryFn: () => fetchMembership(slug), enabled });
export const useMyCertificates = (enabled = true) =>
  useQuery({ queryKey: clubKeys.myCertificates, queryFn: fetchMyCertificates, enabled });

/* ---------- admin ---------- */

export const ADMIN_PAGE_SIZE = 20;

export const fetchAdminMemberships = (status: ClubStatus | undefined, page = 1, limit = ADMIN_PAGE_SIZE, appeal?: 'pending' | 'upheld' | 'denied') =>
  api<MembershipList>('/admin/club-memberships', { query: { status, appeal, page, limit } });

/* ---------- admin: judges panel, fees and appeals ---------- */

const adm = (id: string) => `/admin/club-memberships/${enc(id)}`;
export const judgeKeys = { list: ['admin', 'club-judges'] as const, settings: ['admin', 'club-judge-settings'] as const };
export const fetchJudges = () => api<Judge[]>('/admin/club-judges');
export const createJudge = (body: { name: string; mobile?: string; fee?: number }) => api<Judge>('/admin/club-judges', { method: 'POST', body });
export const updateJudge = (id: string, body: { name?: string; active?: boolean; mobile?: string | null; fee?: number | null }) =>
  api<Judge>(`/admin/club-judges/${enc(id)}`, { method: 'PATCH', body });
export const fetchJudgeSettings = () => api<{ defaultFee: number }>('/admin/club-judge-settings');
export const saveJudgeSettings = (defaultFee: number) => api<{ defaultFee: number }>('/admin/club-judge-settings', { method: 'PATCH', body: { defaultFee } });

export const assignJudges = (id: string, judgeIds: string[]) => api<MembershipDetail>(`${adm(id)}/judges`, { method: 'PUT', body: { judgeIds } });
export const evaluateJudge = (id: string, judgeId: string, body: { decision: EvalDecision; scores?: ReviewScores; feedback?: string }) =>
  api<MembershipDetail>(`${adm(id)}/judges/${enc(judgeId)}/evaluation`, { method: 'POST', body });
export const approveEvaluation = (id: string, judgeId: string, body: { decision: 'approve' | 'reject'; note?: string }) =>
  api<MembershipDetail>(`${adm(id)}/judges/${enc(judgeId)}/approval`, { method: 'POST', body });
export const decideAppeal = (id: string, body: { decision: 'uphold' | 'deny'; note?: string }) =>
  api<MembershipDetail>(`${adm(id)}/appeal/decision`, { method: 'POST', body });

export const fetchAdminMembership = (id: string) => api<MembershipDetail>(`/admin/club-memberships/${enc(id)}`);

export const reviewMembership = (
  id: string,
  body: { decision: 'approve' | 'reject' | 'correction'; scores?: ReviewScores; feedback?: string },
) => api<Membership>(`/admin/club-memberships/${enc(id)}/review`, { method: 'POST', body });

export const issueCertificate = (id: string, indicatorValues: Record<string, number | string> = {}) =>
  api<Certificate>(`/admin/club-memberships/${enc(id)}/certificate`, { method: 'POST', body: { indicatorValues } });

export const revokeCertificate = (code: string, reason: string) =>
  api<Certificate>(`/admin/certificates/${enc(code)}/revoke`, { method: 'POST', body: { reason } });

/* ---------- admin: club management ---------- */

export const fetchAdminClubs = () => api<AdminProClub[]>('/admin/professional-clubs');
export const createClub = (body: ProClubInput) => api<AdminProClub>('/admin/professional-clubs', { method: 'POST', body });
/** PATCH: send only the changed fields. */
export const updateClub = (id: string, body: Partial<ProClubInput>) => api<AdminProClub>(`/admin/professional-clubs/${enc(id)}`, { method: 'PATCH', body });
export const useAdminClubs = () => useQuery({ queryKey: clubKeys.adminClubs, queryFn: fetchAdminClubs });

/* ---------- admin: certificate templates ---------- */

export const fetchTemplates = () => api<CertificateTemplate[]>('/admin/certificate-templates');
export const createTemplate = (body: Partial<CertificateTemplateInput> & { clubId: string; disciplineId: string }) =>
  api<CertificateTemplate>('/admin/certificate-templates', { method: 'POST', body });
export const updateTemplate = (id: string, body: CertificateTemplatePatch) =>
  api<CertificateTemplate>(`/admin/certificate-templates/${enc(id)}`, { method: 'PATCH', body });
export const deleteTemplate = (id: string) => api<{ ok: true }>(`/admin/certificate-templates/${enc(id)}`, { method: 'DELETE' });
export const useTemplates = () => useQuery({ queryKey: clubKeys.templates, queryFn: fetchTemplates, retry: false });
