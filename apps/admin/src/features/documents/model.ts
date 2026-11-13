import { DOC_STATUSES, type DocStatus } from '@/api/schemas';

export const PAGE_SIZE = 20;
export const DEFAULT_STATUS: DocStatus = 'uploaded';
/** Roles that upload documents (admin staff have none). */
export const DOC_ROLES = ['student', 'trainer', 'club_manager', 'organization', 'referee'] as const;

export const DOC_STATUS_VARIANT = {
  pending_upload: 'muted',
  uploaded: 'warning',
  approved: 'success',
  rejected: 'danger',
  rejected_content: 'danger',
} as const;

export interface DocFilters {
  /** undefined = every status («همه»). Absent in the URL = the default review queue. */
  status?: DocStatus;
  role?: string;
  provinceIds: string[];
  sportIds: string[];
  page: number;
}

export const DEFAULT_FILTERS: DocFilters = { status: DEFAULT_STATUS, provinceIds: [], sportIds: [], page: 1 };

const uniq = (a: string[]) => [...new Set(a.filter(Boolean))];

/** Non-PII filters only; invalid values are ignored. */
export function filtersFromParams(sp: URLSearchParams): DocFilters {
  const status = sp.get('status');
  const role = sp.get('role');
  const page = Number(sp.get('page'));
  return {
    status: status === 'all' ? undefined : status && (DOC_STATUSES as readonly string[]).includes(status) ? (status as DocStatus) : DEFAULT_STATUS,
    role: role && (DOC_ROLES as readonly string[]).includes(role) ? role : undefined,
    provinceIds: uniq(sp.getAll('province')),
    sportIds: uniq(sp.getAll('sport')),
    page: Number.isSafeInteger(page) && page >= 1 ? page : 1,
  };
}

export function filtersToParams(f: DocFilters): URLSearchParams {
  const sp = new URLSearchParams();
  if (f.status === undefined) sp.set('status', 'all');
  else if (f.status !== DEFAULT_STATUS) sp.set('status', f.status);
  if (f.role) sp.set('role', f.role);
  for (const id of f.provinceIds) sp.append('province', id);
  for (const id of f.sportIds) sp.append('sport', id);
  if (f.page > 1) sp.set('page', String(f.page));
  return sp;
}

export interface DocSearchBody {
  status?: DocStatus;
  role?: string;
  provinceIds?: string[];
  sportIds?: string[];
  page: number;
  pageSize: number;
}

export function buildSearchBody(f: DocFilters): DocSearchBody {
  const body: DocSearchBody = { page: f.page, pageSize: PAGE_SIZE };
  if (f.status) body.status = f.status;
  if (f.role) body.role = f.role;
  if (f.provinceIds.length) body.provinceIds = f.provinceIds;
  if (f.sportIds.length) body.sportIds = f.sportIds;
  return body;
}

/** A document can be reviewed only while it is waiting for review. */
export const isReviewable = (status: DocStatus) => status === 'uploaded';

export type ViewKind = 'image' | 'pdf' | 'other';
export function viewKind(mime: string | undefined): ViewKind {
  if (mime && /^image\/(jpeg|png|webp)$/i.test(mime)) return 'image';
  if (mime && /^application\/pdf$/i.test(mime)) return 'pdf';
  return 'other';
}
