import type { ApplicantRole, ApplicationItemKey, RegistrationStatus } from '@seko/shared';

/** Row of `GET /admin/registrations`. */
export interface RegistrationRow {
  id: string;
  name: string;
  trackingCode: string;
  role: ApplicantRole;
  city: string;
  photoFileId?: string;
  docsRequired: number;
  docsProvided: number;
  waitingHours: number;
  status: RegistrationStatus;
}

export interface RegistrationList {
  items: RegistrationRow[];
  total: number;
  counts: Record<RegistrationStatus, number>;
}

/** `GET /admin/registrations/stats`. */
export interface RegistrationStats {
  pending: number;
  pendingOver48h: number;
  approvedToday: number;
  avgReviewMinutes: number;
  awaitingCorrection: number;
  unreadableDocs: number;
  byRoleThisWeek: Record<ApplicantRole, number>;
  /** Decisions (approve / reject / correction) in the last 7 days; the base of `avgReviewMinutes`. */
  reviewedThisWeek?: number;
  /** Admin nav badge «برداشت‌ها». */
  pendingWithdrawals?: number;
}

export type ItemStatus = 'ok' | 'rejected' | 'pending';

export interface ApplicationItemDto {
  key: ApplicationItemKey;
  status: ItemStatus;
  note?: string;
}

export interface FileMetaDto {
  id: string;
  kind: 'photo' | 'document';
  mime: string;
  size: number;
  originalName: string;
}

/** `GET /admin/registrations/:id`. */
export interface RegistrationDetail {
  id: string;
  role: ApplicantRole;
  status: RegistrationStatus;
  trackingCode: string;
  data: Record<string, unknown>;
  items: ApplicationItemDto[];
  adminMessage?: string;
  history: { status: RegistrationStatus; at: string; note?: string }[];
  submittedAt: string;
  decidedAt?: string;
  mobile?: string;
  provinceName?: string;
  cityName?: string;
  disciplineNames: string[];
  files: FileMetaDto[];
}

export type QueueSort = 'oldest' | 'newest';

export interface QueueFilters {
  status: RegistrationStatus;
  role?: ApplicantRole;
  provinceId?: string;
  disciplineId?: string;
  q?: string;
  sort: QueueSort;
  page: number;
}

export interface NamedItem {
  id: string;
  name: string;
}

/** Club-180 video review queue (see `fetchVideoQueueStats`). */
export interface VideoQueueStats {
  queued: number | null;
  oldestAt: string | null;
}
