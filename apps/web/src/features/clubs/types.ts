import type { CertificateIndicatorValue, CertificatePreset, CertificateTheme, ClubStatus, IndicatorType } from '@seko/shared';

/** Mirrors `toProClubDto` (apps/api/src/pro-clubs/pro-club.schema.ts). */
export interface ProClub {
  id: string;
  slug: string;
  title: string;
  englishTitle?: string;
  description: string;
  /** Toman. */
  fee: number;
  certificatePrefix: string;
  level: string;
  requirements: string[];
  videoStandards: string[];
  reviewDays: number;
  published: boolean;
}

/** Admin list/create/update DTO: `prefixLocked` = the club issued certificates, so its prefix can no longer change. */
export type AdminProClub = ProClub & { prefixLocked: boolean };

export interface ReviewScores {
  angle?: number;
  stability?: number;
  unassisted?: number;
}

/** Mirrors `toMembershipDto` (apps/api/src/pro-clubs/memberships.service.ts). */
export interface Membership {
  id: string;
  clubId: string;
  clubSlug: string;
  clubTitle: string;
  status: ClubStatus;
  disciplineId: string;
  disciplineName: string;
  holderName: string;
  payment?: { amount: number; trackId: string; status: 'pending' | 'paid' | 'failed'; refNumber?: string; paidAt?: string };
  video?: { fileId: string; submittedAt: string };
  submissionCount: number;
  reviewDueAt?: string;
  review?: { decision: 'approve' | 'reject' | 'correction'; scores?: ReviewScores; feedback?: string; at: string };
  /** The member may file an appeal now (rejected, none filed in this attempt). */
  canAppeal?: boolean;
  appeal?: { status: 'pending' | 'upheld' | 'denied'; reason: string; filedAt: string; decidedAt?: string; decisionNote?: string };
  /** After a denied appeal: one more upload `available`, then `used`. */
  extraSubmission?: 'available' | 'used';
  certificateCode?: string;
  history: { status: ClubStatus; at: string; note?: string }[];
  updatedAt: string;
}

export type EvalDecision = 'approve' | 'reject' | 'correction';
export interface PanelJudgeDto {
  judgeId: string;
  name: string;
  evaluation?: { decision: EvalDecision; scores?: ReviewScores; feedback?: string; at: string };
  approval?: { status: 'approved' | 'rejected'; note?: string; at: string; fee?: number; feeStatus?: 'owed' | 'paid' };
}
export interface JudgingDto {
  assignedAt: string;
  outcome?: 'approved' | 'rejected' | 'correction_required';
  judges: PanelJudgeDto[];
}
/** Admin judges list entry. `effectiveFee` = own fee or the platform default (Toman). */
export interface Judge {
  id: string;
  name: string;
  active: boolean;
  mobile?: string;
  fee?: number;
  effectiveFee: number;
}

/** `GET …/membership` when the user never joined. */
export type MembershipOrNone = Membership | { status: 'not_registered' };

export const hasMembership = (m: MembershipOrNone | undefined): m is Membership => !!m && 'id' in m;

/**
 * `POST …/membership/payment` result. Payment fields are absent for a free club. Since p13 the fee goes through the
 * shared PaymentsService: `redirectUrl` (= `payUrl`) opens the gateway, whose callback advances the membership.
 */
export type PaymentStart = Membership & { amount: number; trackId?: string; paymentId?: string; redirectUrl?: string; payUrl?: string };

/** Admin detail = membership + owner mobile + last video file. */
export interface MembershipDetail extends Membership {
  mobile?: string;
  judging?: JudgingDto;
  videoFile?: { id: string; kind: string; mime: string; size: number; originalName: string };
}

export interface MembershipList {
  items: Membership[];
  total: number;
  page: number;
  limit: number;
}

/** Mirrors `toCertificateDto` (apps/api/src/pro-clubs/certificates.service.ts). */
export interface Certificate {
  code: string;
  status: 'active' | 'revoked';
  holderName: string;
  clubTitle: string;
  clubSlug: string;
  disciplineId: string;
  discipline: string;
  level: string;
  issuedAt: string;
  qrPayload: string;
  revokedAt?: string;
  /** Template snapshot at issue time; absent on certificates issued before templates existed. */
  theme?: CertificateTheme;
  indicators?: CertificateIndicatorValue[];
}

/** Public `GET /verify/:code` — never contains mobile, national id or user ids. */
export interface VerifyResult {
  valid: boolean;
  code: string;
  status: 'active' | 'revoked';
  holderName: string;
  clubTitle: string;
  discipline: string;
  level: string;
  issuedAt: string;
  indicators?: CertificateIndicatorValue[];
}

/** Mirrors `toTemplateDto` (apps/api/src/pro-clubs/certificate-templates.service.ts). */
export interface CertificateTemplate {
  id: string;
  clubId: string;
  disciplineId: string;
  disciplineName: string;
  preset: CertificatePreset;
  primaryColor: string;
  accentColor: string;
  logoFileId: string | null;
  heading: string;
  bodyText: string;
  indicators: { key: string; label: string; type: IndicatorType; unit?: string; order: number }[];
}
