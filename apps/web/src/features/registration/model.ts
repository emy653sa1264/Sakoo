import { fromJalali, isStrongPassword, toPersianDigits, isValidIranMobile, isValidIranianNationalId } from '@sakko/web-common';

export const ROLES = ['student', 'trainer', 'club_manager', 'organization', 'referee'] as const;
export type Role = (typeof ROLES)[number];
export const isRole = (v: unknown): v is Role => typeof v === 'string' && (ROLES as readonly string[]).includes(v);

/** Titles, one-line descriptions and review SLA: v1.1 `10` section 5-1 and 5-3. */
export const ROLE_INFO: Record<Role, { title: string; description: string; sla: string }> = {
  student: { title: 'هنرجو', description: 'ثبت‌نام، انتخاب مربی، دریافت حکم', sla: 'فوری' },
  trainer: { title: 'مربی', description: 'مدیریت هنرجویان، ثبت تمرین، صدور درخواست حکم', sla: '۳ روز کاری' },
  club_manager: { title: 'مدیر باشگاه', description: 'مدیریت هنرجویان و مربیان باشگاه', sla: '۵ روز کاری' },
  organization: { title: 'شخص حقوقی', description: 'مدیریت مجموعه، شعبه‌ها و قراردادها', sla: '۵ روز کاری' },
  referee: { title: 'داور', description: 'داوری پرونده‌های حکم', sla: '۳ روز کاری' },
};

// ---- documents --------------------------------------------------------------------------------

export const DOC_TYPES = [
  'profile_photo',
  'national_card',
  'coaching_certificate',
  'education_certificate',
  'club_license',
  'club_stamp',
  'establishment_notice',
  'representative_letter',
  'referee_certificate',
] as const;
export type DocType = (typeof DOC_TYPES)[number];
export const isDocType = (v: unknown): v is DocType => typeof v === 'string' && (DOC_TYPES as readonly string[]).includes(v);

export const DOC_LABELS: Record<DocType, string> = {
  profile_photo: 'عکس پروفایل',
  national_card: 'کارت ملی',
  coaching_certificate: 'حکم مربیگری',
  education_certificate: 'مدرک تحصیلی',
  club_license: 'پروانهٔ باشگاه',
  club_stamp: 'تصویر مهر باشگاه',
  establishment_notice: 'آگهی تأسیس',
  representative_letter: 'معرفی‌نامهٔ نماینده',
  referee_certificate: 'حکم داوری',
};

/** v1.1 `10` section 5-3. The organisation's national card is the representative's. */
export const ROLE_DOCS: Record<Role, { required: DocType[]; optional: DocType[] }> = {
  student: { required: ['profile_photo'], optional: [] },
  trainer: { required: ['profile_photo', 'national_card', 'coaching_certificate'], optional: ['education_certificate'] },
  club_manager: { required: ['profile_photo', 'national_card', 'club_license', 'club_stamp'], optional: [] },
  organization: { required: ['national_card', 'establishment_notice', 'representative_letter'], optional: [] },
  referee: { required: ['profile_photo', 'national_card', 'referee_certificate'], optional: [] },
};

export interface DocLimit {
  maxBytes: number;
  mime: string[];
}
export type DocLimits = Record<string, DocLimit>;

const MB = 1024 * 1024;
/** Used only when GET /api/settings/public does not provide `documents.limits` (v1.1 defaults). */
export function defaultLimit(type: DocType): DocLimit {
  return type === 'profile_photo'
    ? { maxBytes: 2 * MB, mime: ['image/jpeg', 'image/png'] }
    : { maxBytes: 5 * MB, mime: ['image/jpeg', 'image/png', 'application/pdf'] };
}
export const limitFor = (limits: DocLimits | undefined, type: DocType): DocLimit => limits?.[type] ?? defaultLimit(type);

const MIME_LABEL: Record<string, string> = { 'image/jpeg': 'JPG', 'image/png': 'PNG', 'application/pdf': 'PDF', 'image/webp': 'WEBP' };
export const formatsLabel = (limit: DocLimit) => limit.mime.map((m) => MIME_LABEL[m] ?? m).join('، ');
const mbOf = (bytes: number) => Number((bytes / MB).toFixed(1));

/** Local pre-validation: returns a Persian message, or null when the file may be uploaded. */
export function validateFile(file: { size: number; type: string }, limit: DocLimit): string | null {
  if (file.size <= 0) return 'فایل خالی است';
  if (!limit.mime.includes(file.type)) return `فرمت فایل مجاز نیست؛ فرمت‌های مجاز: ${formatsLabel(limit)}`;
  if (file.size > limit.maxBytes) return `حجم فایل بیش از حد مجاز است (حداکثر ${toPersianDigits(String(mbOf(limit.maxBytes)))} مگابایت)`;
  return null;
}

// ---- common fields ----------------------------------------------------------------------------

export interface CommonValues {
  firstName: string;
  lastName: string;
  nationalId: string;
  birthDate: string; // Jalali text typed by the user
  gender: '' | 'male' | 'female';
  mobile: string;
  provinceId: string;
  cityId: string;
  sportId: string;
}
export const EMPTY_COMMON: CommonValues = {
  firstName: '',
  lastName: '',
  nationalId: '',
  birthDate: '',
  gender: '',
  mobile: '',
  provinceId: '',
  cityId: '',
  sportId: '',
};
/** Field order = focus order for the first invalid field. */
export const COMMON_ORDER = [
  'firstName',
  'lastName',
  'nationalId',
  'birthDate',
  'gender',
  'mobile',
  'password',
  'passwordConfirm',
  'provinceId',
  'cityId',
  'sportId',
] as const;
export type CommonField = (typeof COMMON_ORDER)[number];
export type Errors<K extends string = string> = Partial<Record<K, string>>;

export const MSG = {
  required: 'این فیلد الزامی است',
  nationalId: 'کد ملی معتبر نیست',
  mobile: 'شمارهٔ موبایل معتبر نیست؛ با ۰۹ شروع می‌شود و ۱۱ رقم دارد',
  password: 'رمز عبور باید حداقل ۸ نویسه و شامل حرف انگلیسی و رقم باشد',
  passwordConfirm: 'تکرار رمز عبور با رمز عبور یکسان نیست',
  jalali: 'تاریخ شمسی معتبر نیست؛ نمونه: ۱۳۸۰/۰۱/۱۵',
  tooYoung: 'سن باید حداقل ۵ سال باشد',
  tooOld: 'سن نباید بیش از ۱۰۰ سال باشد',
  future: 'تاریخ نمی‌تواند در آینده باشد',
  mustBeFuture: 'تاریخ انقضا باید در آینده باشد',
  endBeforeStart: 'تاریخ انقضا باید بعد از تاریخ صدور باشد',
  name: 'حداقل ۲ و حداکثر ۵۰ نویسه',
} as const;

/** Today's ISO date in Tehran (fixed +03:30, like the rest of the app). */
export function todayIso(now: number = Date.now()): string {
  return new Date(now + (3 * 60 + 30) * 60_000).toISOString().slice(0, 10);
}

const shiftYears = (iso: string, years: number) => `${String(Number(iso.slice(0, 4)) + years).padStart(4, '0')}${iso.slice(4)}`;

export function validateBirthDate(text: string, today: string): { iso: string | null; error?: string } {
  if (!text.trim()) return { iso: null, error: MSG.required };
  const iso = fromJalali(text);
  if (!iso) return { iso: null, error: MSG.jalali };
  if (iso > shiftYears(today, -5)) return { iso: null, error: MSG.tooYoung };
  if (iso < shiftYears(today, -100)) return { iso: null, error: MSG.tooOld };
  return { iso };
}

export function passwordStrength(p: string): { level: 0 | 1 | 2 | 3; label: string } {
  if (!p) return { level: 0, label: '' };
  if (!isStrongPassword(p)) return { level: 1, label: 'ضعیف' };
  let score = 0;
  if (p.length >= 12) score++;
  if (/[A-Z]/.test(p) && /[a-z]/.test(p)) score++;
  if (/[^A-Za-z0-9]/.test(p)) score++;
  return score >= 2 ? { level: 3, label: 'قوی' } : { level: 2, label: 'متوسط' };
}

const nameOk = (v: string) => v.trim().length >= 2 && v.trim().length <= 50;

export function validateCommon(v: CommonValues, password: string, passwordConfirm: string, today: string): Errors<CommonField> {
  const e: Errors<CommonField> = {};
  if (!nameOk(v.firstName)) e.firstName = v.firstName.trim() ? MSG.name : MSG.required;
  if (!nameOk(v.lastName)) e.lastName = v.lastName.trim() ? MSG.name : MSG.required;
  if (!isValidIranianNationalId(v.nationalId)) e.nationalId = MSG.nationalId;
  const b = validateBirthDate(v.birthDate, today);
  if (b.error) e.birthDate = b.error;
  if (v.gender !== 'male' && v.gender !== 'female') e.gender = 'جنسیت را انتخاب کنید';
  if (!isValidIranMobile(v.mobile)) e.mobile = MSG.mobile;
  if (!isStrongPassword(password)) e.password = MSG.password;
  if (!passwordConfirm || passwordConfirm !== password) e.passwordConfirm = MSG.passwordConfirm;
  if (!v.provinceId) e.provinceId = 'استان را انتخاب کنید';
  if (!v.cityId) e.cityId = v.provinceId ? 'شهر را انتخاب کنید' : 'ابتدا استان را انتخاب کنید';
  if (!v.sportId) e.sportId = 'رشتهٔ ورزشی را انتخاب کنید';
  return e;
}

/** First key of `order` that has an error. */
export const firstError = <K extends string>(errors: Errors<K>, order: readonly K[]): K | undefined => order.find((k) => errors[k]);

export const fieldId = (name: string) => `reg-${name}`;
export const focusField = (name: string) => document.getElementById(fieldId(name))?.focus();
