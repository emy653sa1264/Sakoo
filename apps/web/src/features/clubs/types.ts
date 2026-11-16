import type { ClubStatus } from '@seko/shared';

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
  certificateCode?: string;
  history: { status: ClubStatus; at: string; note?: string }[];
  updatedAt: string;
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
}
