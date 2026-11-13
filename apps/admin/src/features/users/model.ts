import { ACCOUNT_STATUSES, type AccountStatus } from '@/api/schemas';

export const PAGE_SIZE = 20;
export const MIN_REASON = 5;
export const MAX_REASON = 500;

export const ROLE_LABELS: Record<string, string> = {
  student: 'هنرجو',
  trainer: 'مربی',
  club_manager: 'مدیر باشگاه',
  organization: 'سازمان',
  referee: 'داور',
  super_admin: 'مدیر کل',
  users_admin: 'مدیر کاربران',
  finance_admin: 'مدیر مالی',
  shop_admin: 'مدیر فروشگاه',
  clubs_admin: 'مدیر باشگاه‌ها',
  judging_admin: 'مدیر داوری',
  content_admin: 'مدیر محتوا',
  support: 'پشتیبانی',
};
export const FILTER_ROLES = Object.keys(ROLE_LABELS);
export const roleLabel = (r: string) => ROLE_LABELS[r] ?? r;

export const STATUS_LABELS: Record<AccountStatus, string> = {
  unverified: 'تأیید نشده',
  pending_review: 'در انتظار بررسی',
  approved: 'تأیید شده',
  rejected: 'ردشده',
  suspended: 'معلق',
  blocked: 'مسدود',
};
export const STATUS_VARIANT = {
  unverified: 'muted',
  pending_review: 'warning',
  approved: 'success',
  rejected: 'danger',
  suspended: 'warning',
  blocked: 'danger',
} as const;

export const GENDER_LABELS: Record<string, string> = { male: 'مرد', female: 'زن' };

export const DOC_TYPE_LABELS: Record<string, string> = {
  profile_photo: 'عکس پروفایل',
  national_card: 'کارت ملی',
  coaching_certificate: 'گواهینامه مربیگری',
  education_certificate: 'مدرک تحصیلی',
  club_license: 'پروانه باشگاه',
  club_stamp: 'مهر باشگاه',
  establishment_notice: 'آگهی تأسیس',
  representative_letter: 'معرفی‌نامه نماینده',
  referee_certificate: 'گواهینامه داوری',
  other: 'سایر',
};
export const DOC_STATUS_LABELS: Record<string, string> = {
  pending_upload: 'در انتظار بارگذاری',
  uploaded: 'بارگذاری شده',
  rejected_content: 'محتوای نامعتبر',
  approved: 'تأیید شده',
  rejected: 'ردشده',
};

/** Role-specific profile fields (v1.1 10 5-3). Unknown keys are still shown, as plain text. */
export const PROFILE_LABELS: Record<string, string> = {
  level: 'سطح',
  yearsOfExperience: 'سال‌های سابقه',
  clubName: 'نام باشگاه',
  licenseNumber: 'شماره پروانه',
  licenseIssuedAt: 'تاریخ صدور پروانه',
  licenseExpiresAt: 'تاریخ انقضای پروانه',
  legalName: 'نام حقوقی',
  nationalEntityId: 'شناسه ملی',
  registrationNumber: 'شماره ثبت',
  representativeName: 'نام نماینده',
  representativeTitle: 'سمت نماینده',
  refereeCertificateNumber: 'شماره گواهینامه داوری',
};
export const PROFILE_DATE_KEYS: ReadonlySet<string> = new Set(['licenseIssuedAt', 'licenseExpiresAt']);

const USERS_ADMINS = ['super_admin', 'users_admin'] as const;

export interface StatusAction {
  key: 'approve' | 'reject' | 'suspend' | 'block' | 'reactivate' | 'unblock';
  label: string;
  /** Target status sent as `to`. */
  to: AccountStatus;
  /** Current statuses this action is offered from. */
  from: readonly AccountStatus[];
  reasonRequired: boolean;
  /** Admin roles the server allows to run it. */
  roles: readonly string[];
  danger: boolean;
}

/**
 * Mirrors the server transition table (Task 8): pending_review -> approved|rejected|suspended|blocked;
 * rejected -> pending_review (user resubmit)|blocked; approved -> suspended|blocked; suspended -> approved|blocked;
 * blocked -> approved (admin only). unverified -> pending_review and rejected -> pending_review are SYSTEM/user
 * driven: deliberately no UI action. The server stays the authority; this only decides which buttons to offer.
 */
export const STATUS_ACTIONS: readonly StatusAction[] = [
  { key: 'approve', label: 'تأیید حساب', to: 'approved', from: ['pending_review'], reasonRequired: false, roles: USERS_ADMINS, danger: false },
  { key: 'reject', label: 'رد حساب', to: 'rejected', from: ['pending_review'], reasonRequired: true, roles: USERS_ADMINS, danger: true },
  { key: 'suspend', label: 'تعلیق', to: 'suspended', from: ['pending_review', 'approved'], reasonRequired: true, roles: USERS_ADMINS, danger: true },
  { key: 'block', label: 'مسدودسازی', to: 'blocked', from: ['pending_review', 'rejected', 'approved', 'suspended'], reasonRequired: true, roles: USERS_ADMINS, danger: true },
  { key: 'reactivate', label: 'فعال‌سازی مجدد', to: 'approved', from: ['suspended'], reasonRequired: false, roles: USERS_ADMINS, danger: false },
  { key: 'unblock', label: 'رفع مسدودیت', to: 'approved', from: ['blocked'], reasonRequired: true, roles: USERS_ADMINS, danger: false },
];

export function actionsFor(status: AccountStatus, role: string): StatusAction[] {
  return STATUS_ACTIONS.filter((a) => a.from.includes(status) && a.roles.includes(role));
}

/** Reason validation shared by the dialog. Returns a Persian error or null. */
export function reasonError(reason: string, required: boolean): string | null {
  const t = reason.trim();
  if (t.length === 0) return required ? 'ثبت دلیل الزامی است' : null;
  if (t.length < MIN_REASON) return 'دلیل باید دست‌کم ۵ نویسه باشد';
  return null;
}

// ---- list filters ---------------------------------------------------------------------------

export interface UserFilters {
  role?: string;
  status?: AccountStatus;
  provinceIds: string[];
  cityIds: string[];
  sportIds: string[];
  page: number;
}

export const EMPTY_FILTERS: UserFilters = { provinceIds: [], cityIds: [], sportIds: [], page: 1 };

const uniq = (a: string[]) => [...new Set(a.filter(Boolean))];

/** Reads ONLY the non-PII filters from the URL (never `q`); invalid values are ignored. */
export function filtersFromParams(sp: URLSearchParams): UserFilters {
  const role = sp.get('role');
  const status = sp.get('status');
  const page = Number(sp.get('page'));
  const provinceIds = uniq(sp.getAll('province'));
  return {
    role: role && FILTER_ROLES.includes(role) ? role : undefined,
    status: status && (ACCOUNT_STATUSES as readonly string[]).includes(status) ? (status as AccountStatus) : undefined,
    provinceIds,
    // a city filter without a province is meaningless (the city control is disabled until a province is chosen)
    cityIds: provinceIds.length ? uniq(sp.getAll('city')) : [],
    sportIds: uniq(sp.getAll('sport')),
    page: Number.isSafeInteger(page) && page >= 1 ? page : 1,
  };
}

/** Writes ONLY the non-PII filters. `q` is deliberately not a parameter: search text never reaches the URL. */
export function filtersToParams(f: UserFilters): URLSearchParams {
  const sp = new URLSearchParams();
  if (f.role) sp.set('role', f.role);
  if (f.status) sp.set('status', f.status);
  for (const id of f.provinceIds) sp.append('province', id);
  for (const id of f.cityIds) sp.append('city', id);
  for (const id of f.sportIds) sp.append('sport', id);
  if (f.page > 1) sp.set('page', String(f.page));
  return sp;
}

export interface SearchBody {
  role?: string;
  status?: AccountStatus;
  provinceIds?: string[];
  cityIds?: string[];
  sportIds?: string[];
  q?: string;
  page: number;
  pageSize: number;
}

export function buildSearchBody(f: UserFilters, q: string): SearchBody {
  const body: SearchBody = { page: f.page, pageSize: PAGE_SIZE };
  if (f.role) body.role = f.role;
  if (f.status) body.status = f.status;
  if (f.provinceIds.length) body.provinceIds = f.provinceIds;
  if (f.cityIds.length) body.cityIds = f.cityIds;
  if (f.sportIds.length) body.sportIds = f.sportIds;
  if (q.trim()) body.q = q.trim();
  return body;
}

/** 32-bit FNV-1a, hex. Not cryptographic: it only keeps PII text out of cache keys. */
function hash32(s: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(16);
}

/**
 * React Query key for a search: the NON-PII filter fields in clear plus a hash of `q` (a name, national ID or
 * mobile fragment is PII and keys show up in devtools and error reports). A hash collision can therefore only
 * confuse two searches with identical non-PII filters; the cache is in-memory only and never persisted.
 */
export function searchKey(body: SearchBody): readonly ['users', 'search', Omit<SearchBody, 'q'>, string] {
  const { q, ...rest } = body;
  return ['users', 'search', rest, q ? hash32(q) : ''];
}

// ---- text helpers ---------------------------------------------------------------------------

/** Normalises Persian text for matching: Arabic ي/ك -> ی/ک, strips ZWNJ, tatweel and diacritics. */
export function normalizeFa(s: string): string {
  return s
    .replace(/\u064A/g, '\u06CC')
    .replace(/\u0643/g, '\u06A9')
    .replace(/[\u200c\u0640\u064B-\u065F\u0670]/g, '');
}

/**
 * Who performed a status change. A null actor means the system, EXCEPT the two user-initiated resubmissions
 * (rejected|unverified -> pending_review), which the user did themselves.
 */
export function actorLabel(h: { actorName?: string | null; from: AccountStatus; to: AccountStatus }): string {
  if (h.actorName) return h.actorName;
  const resubmit = h.to === 'pending_review' && (h.from === 'rejected' || h.from === 'unverified');
  return resubmit ? 'کاربر' : 'سامانه';
}
