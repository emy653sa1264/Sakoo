import type { NamedItem } from '@/lib/queries';
import {
  ClubManagerApplication,
  CoachApplication,
  LegalEntityApplication,
  ParentApplication,
  SellerApplication,
  StudentApplication,
  guardianIssue,
  isMinor,
  toPersianDigits,
  type ApplicantRole,
  type ApplicationItemKey,
} from '@seko/shared';
import { Building2, ClipboardList, Heart, Network, Store, User, type LucideIcon } from 'lucide-react';
import type { z } from 'zod';

/* ---------- roles & steps ---------- */

export const ROLE_INFO: Record<ApplicantRole, { title: string; desc: string; icon: LucideIcon }> = {
  coach: { title: 'مربی', desc: 'کلاس، شاگرد و برنامهٔ تمرینی', icon: ClipboardList },
  student: { title: 'هنرجو', desc: 'تمرین، پیشرفت و نشان‌ها', icon: User },
  parent: { title: 'والدین', desc: 'پیگیری فرزند', icon: Heart },
  club_manager: { title: 'مدیر باشگاه', desc: 'مربیان، کلاس‌ها و درآمد', icon: Building2 },
  legal_entity: { title: 'اشخاص حقوقی', desc: 'هیئت، فدراسیون و سازمان', icon: Network },
  seller: { title: 'فروشنده', desc: 'فروش لوازم ورزشی در فروشگاه سِکو', icon: Store },
};
/** Board 03 order. */
export const ROLE_ORDER: ApplicantRole[] = ['coach', 'student', 'parent', 'club_manager', 'legal_entity', 'seller'];

export type StepKey = 'role' | 'info' | 'docs' | 'coach' | 'review';
export const STEP_LABEL: Record<StepKey, string> = {
  role: 'انتخاب نقش',
  info: 'اطلاعات',
  docs: 'مدارک',
  coach: 'مربی شما',
  review: 'بازبینی',
};

export function stepsFor(role: ApplicantRole): StepKey[] {
  return role === 'student' ? ['role', 'info', 'coach', 'review'] : ['role', 'info', 'docs', 'review'];
}

/* ---------- fields ---------- */

export type FileField =
  | 'photoFileId'
  | 'certificateFileId'
  | 'licenseFileId'
  | 'appointmentFileId'
  | 'nationalCardFileId'
  | 'businessLicenseFileId';
export type TextField =
  | 'firstName'
  | 'lastName'
  | 'nationalId'
  | 'birthDate'
  | 'guardianMobile'
  | 'guardianConsent'
  | 'provinceId'
  | 'cityId'
  | 'disciplines'
  | 'relation'
  | 'studentName'
  | 'disciplineId'
  | 'organizationName'
  | 'position'
  | 'storeName'
  | 'storeDescription'
  | 'coachCode';

export interface DocSpec {
  field: FileField;
  item: ApplicationItemKey;
  kind: 'photo' | 'document';
  title: string;
  hint: string;
  accept: string;
  optional?: boolean;
}

export const MAX_UPLOAD_BYTES = 5 * 1024 * 1024;
const IMG = 'image/jpeg,image/png';
const DOC = 'image/jpeg,image/png,application/pdf';
const DOC_HINT = 'JPG، PNG یا PDF · حداکثر ۵ مگابایت';

const PHOTO: DocSpec = {
  field: 'photoFileId',
  item: 'photo',
  kind: 'photo',
  title: 'عکس ۳×۴',
  hint: 'پس‌زمینهٔ روشن، صورت کامل و بدون عینک آفتابی · JPG یا PNG',
  accept: IMG,
};
const NATIONAL_CARD: DocSpec = {
  field: 'nationalCardFileId',
  item: 'nationalCard',
  kind: 'document',
  title: 'کارت ملی',
  hint: DOC_HINT,
  accept: DOC,
  optional: true,
};
const doc = (field: FileField, item: ApplicationItemKey, title: string): DocSpec => ({ field, item, kind: 'document', title, hint: DOC_HINT, accept: DOC });
/** A seller's photo is the store logo shown on the shop. */
const LOGO: DocSpec = { ...PHOTO, title: 'لوگو یا عکس فروشگاه', hint: 'تصویر مربع و روشن · JPG یا PNG' };

export const DOCS: Record<ApplicantRole, DocSpec[]> = {
  coach: [PHOTO, doc('certificateFileId', 'certificate', 'گواهی مربیگری'), NATIONAL_CARD],
  student: [PHOTO, NATIONAL_CARD],
  club_manager: [PHOTO, doc('licenseFileId', 'license', 'مجوز باشگاه'), NATIONAL_CARD],
  parent: [NATIONAL_CARD],
  legal_entity: [PHOTO, doc('appointmentFileId', 'appointment', 'حکم انتصاب'), NATIONAL_CARD],
  seller: [LOGO, { ...doc('businessLicenseFileId', 'businessLicense', 'جواز کسب'), optional: true }, NATIONAL_CARD],
};

/** Documents collected on a given step (the student's photo lives in the info step). */
export function docsInStep(role: ApplicantRole, step: StepKey): DocSpec[] {
  const docsStep: StepKey = role === 'student' ? 'info' : 'docs';
  return step === docsStep ? DOCS[role] : [];
}

const LOCATION: TextField[] = ['provinceId', 'cityId'];
/** Non-file fields of the info step, in form order. */
export const INFO_FIELDS: Record<ApplicantRole, TextField[]> = {
  coach: ['firstName', 'lastName', 'nationalId', 'disciplines', ...LOCATION],
  student: ['firstName', 'lastName', 'nationalId', 'birthDate', 'guardianMobile', 'guardianConsent'],
  club_manager: ['firstName', 'lastName', 'nationalId', ...LOCATION],
  parent: ['firstName', 'lastName', 'nationalId', 'relation', 'studentName', 'disciplineId', ...LOCATION],
  legal_entity: ['firstName', 'lastName', 'nationalId', 'organizationName', 'position', ...LOCATION],
  seller: ['firstName', 'lastName', 'nationalId', 'storeName', 'storeDescription', ...LOCATION],
};
const GUARDIAN = new Set<TextField>(['guardianMobile', 'guardianConsent']);
/** The info fields that apply to this person: a parent's number and consent only under 18. */
export const infoFieldsOf = (role: ApplicantRole, d: Pick<Draft, 'birthDate'>) =>
  INFO_FIELDS[role].filter((f) => !GUARDIAN.has(f) || (!!d.birthDate && isMinor(d.birthDate)));
/** Info fields that may stay empty. */
export const OPTIONAL_FIELDS = new Set<TextField>(['storeDescription']);

export const FIELD_LABEL: Record<TextField, string> = {
  firstName: 'نام',
  lastName: 'نام خانوادگی',
  nationalId: 'کد ملی',
  birthDate: 'تاریخ تولد',
  guardianMobile: 'موبایل پدر یا مادر',
  guardianConsent: 'رضایت پدر یا مادر',
  provinceId: 'استان',
  cityId: 'شهر',
  disciplines: 'رشتهٔ ورزشی',
  relation: 'نسبت با هنرجو',
  studentName: 'نام و نام خانوادگی فرزند',
  disciplineId: 'رشتهٔ ورزشی فرزند',
  organizationName: 'نام سازمان',
  position: 'سمت',
  storeName: 'نام فروشگاه',
  storeDescription: 'معرفی فروشگاه',
  coachCode: 'کد مربی',
};

/** Server refusals about the national id; the forms show them on that field. */
export const NATIONAL_ID_ERRORS = new Set(['NATIONAL_ID_IN_USE', 'NATIONAL_ID_MISMATCH']);

export const RELATION_LABEL = { father: 'پدر', mother: 'مادر' } as const;

export const ITEM_LABEL: Record<ApplicationItemKey, string> = {
  personal: 'اطلاعات فردی',
  photo: 'عکس ۳×۴',
  certificate: 'گواهی مربیگری',
  license: 'مجوز باشگاه',
  appointment: 'حکم انتصاب',
  nationalCard: 'کارت ملی',
  businessLicense: 'جواز کسب',
};

/* ---------- draft ---------- */

export interface FileMeta {
  name: string;
  size: number;
}

export interface Draft extends Record<TextField, unknown> {
  role: ApplicantRole;
  firstName: string;
  lastName: string;
  nationalId: string;
  birthDate: string;
  guardianMobile: string;
  guardianConsent: boolean;
  provinceId: string;
  cityId: string;
  disciplines: string[];
  relation: '' | 'father' | 'mother';
  studentName: string;
  disciplineId: string;
  organizationName: string;
  position: string;
  storeName: string;
  storeDescription: string;
  coachCode: string;
  photoFileId: string;
  certificateFileId: string;
  licenseFileId: string;
  appointmentFileId: string;
  nationalCardFileId: string;
  businessLicenseFileId: string;
  termsAccepted: boolean;
  /** Display info for uploaded files (not sent). */
  files: Partial<Record<FileField, FileMeta>>;
  /** Chosen coach display (not sent). */
  coach?: { name: string; code: string };
  /** Sports this user suggested («رشتهٔ من در فهرست نیست»); not on the public list until approved (not sent). */
  customDisciplines?: NamedItem[];
}

export const emptyDraft = (role: ApplicantRole): Draft => ({
  role,
  firstName: '',
  lastName: '',
  nationalId: '',
  birthDate: '',
  guardianMobile: '',
  guardianConsent: false,
  provinceId: '',
  cityId: '',
  disciplines: [],
  relation: '',
  studentName: '',
  disciplineId: '',
  organizationName: '',
  position: '',
  storeName: '',
  storeDescription: '',
  coachCode: '',
  photoFileId: '',
  certificateFileId: '',
  licenseFileId: '',
  appointmentFileId: '',
  nationalCardFileId: '',
  businessLicenseFileId: '',
  termsAccepted: false,
  files: {},
});

/* ---------- validation ---------- */

const SCHEMA: Record<ApplicantRole, z.ZodObject> = {
  coach: CoachApplication,
  student: StudentApplication,
  club_manager: ClubManagerApplication,
  parent: ParentApplication,
  legal_entity: LegalEntityApplication,
  seller: SellerApplication,
};

const SELECT_FIELDS = new Set<string>(['provinceId', 'cityId', 'relation', 'disciplineId']);

function requiredMessage(field: string): string {
  if (field === 'disciplines') return 'حداقل یک رشته را انتخاب کنید.';
  if (field === 'coachCode') return 'مربی خود را انتخاب کنید یا کد او را وارد کنید.';
  if (field === 'birthDate') return 'تاریخ تولد را کامل وارد کنید.';
  if (field === 'guardianConsent') return 'رضایت پدر یا مادر الزامی است.';
  if (field === 'termsAccepted') return 'پذیرش قوانین الزامی است.';
  if (field.endsWith('FileId')) return 'بارگذاری این مدرک الزامی است.';
  if (SELECT_FIELDS.has(field)) return 'یک گزینه را انتخاب کنید.';
  return 'این فیلد الزامی است.';
}

/** Persian text for a zod issue (shared custom messages are already Persian). */
function issueMessage(field: string, issue: z.core.$ZodIssue): string {
  if (issue.code === 'too_small') return field === 'disciplines' ? requiredMessage(field) : `حداقل ${toPersianDigits(Number(issue.minimum))} حرف وارد کنید.`;
  if (issue.code === 'too_big') {
    const max = toPersianDigits(Number(issue.maximum));
    return field === 'disciplines' ? `حداکثر ${max} رشته را انتخاب کنید.` : `حداکثر ${max} حرف مجاز است.`;
  }
  if (issue.code === 'custom' || issue.code === 'invalid_value') {
    return issue.code === 'custom' ? toPersianDigits(issue.message) : requiredMessage(field);
  }
  return requiredMessage(field);
}

const isEmpty = (v: unknown) => v === undefined || v === null || v === '' || v === false || (Array.isArray(v) && v.length === 0);

/** Validates one field set against the role's shared schema. Returns `{field: message}`; empty when valid. */
export function validateFields(role: ApplicantRole, fields: { name: string; optional?: boolean }[], draft: Draft): Record<string, string> {
  const errors: Record<string, string> = {};
  const values = draft as unknown as Record<string, unknown>;
  const check: Record<string, true> = {};
  for (const { name, optional } of fields) {
    if (isEmpty(values[name])) {
      if (!optional) errors[name] = requiredMessage(name);
    } else check[name] = true;
  }
  const keys = Object.keys(check);
  if (keys.length) {
    const res = SCHEMA[role].pick(check).safeParse(Object.fromEntries(keys.map((k) => [k, values[k]])));
    if (!res.success) {
      for (const issue of res.error.issues) {
        const field = String(issue.path[0]);
        errors[field] ??= issueMessage(field, issue);
      }
    }
  }
  return errors;
}

/** `ownMobile`: a parent's number must be a different one. */
export function validateStep(role: ApplicantRole, step: StepKey, draft: Draft, ownMobile?: string): Record<string, string> {
  const fields: { name: string; optional?: boolean }[] = [];
  if (step === 'info') fields.push(...infoFieldsOf(role, draft).map((name) => ({ name, optional: OPTIONAL_FIELDS.has(name) })));
  if (step === 'coach') fields.push({ name: 'coachCode' });
  if (step === 'review') fields.push({ name: 'termsAccepted' });
  fields.push(...docsInStep(role, step).map((d) => ({ name: d.field, optional: d.optional })));
  const errors = validateFields(role, fields, draft);
  const issue = step === 'info' && role === 'student' ? guardianIssue(draft, ownMobile) : null;
  if (issue) errors[issue.field] ??= issue.message;
  return errors;
}

/** The request body for POST /registrations: only the fields of the chosen role. */
export function buildPayload(draft: Draft): Record<string, unknown> {
  const { role } = draft;
  const out: Record<string, unknown> = { role, termsAccepted: draft.termsAccepted };
  const values = draft as unknown as Record<string, unknown>;
  for (const f of infoFieldsOf(role, draft)) if (!(OPTIONAL_FIELDS.has(f) && !values[f])) out[f] = values[f];
  if (role === 'student') out.coachCode = draft.coachCode;
  for (const d of DOCS[role]) if (draft[d.field]) out[d.field] = draft[d.field];
  return out;
}

/* ---------- draft storage (per-viewer convenience) ---------- */
// Drafts live only for this browser session (sessionStorage) and never contain the national id, birth date or a parent's number,
// so a shared phone does not keep someone's identity data. All drafts are wiped on sign-out.

const DRAFT_PREFIX = 'seko.registerDraft.';
const draftKey = (userId: string) => `${DRAFT_PREFIX}${userId}`;

export function saveDraft(userId: string, draft: Draft, step: number): void {
  try {
    sessionStorage.setItem(draftKey(userId), JSON.stringify({ draft: { ...draft, nationalId: '', birthDate: '', guardianMobile: '' }, step }));
  } catch {
    /* storage unavailable */
  }
}

export function loadDraft(userId: string): { draft: Draft; step: number } | null {
  try {
    const raw = sessionStorage.getItem(draftKey(userId));
    if (!raw) return null;
    const v = JSON.parse(raw) as { draft: Draft; step: number };
    return v && v.draft && typeof v.step === 'number' ? { ...v, draft: { ...emptyDraft(v.draft.role), ...v.draft } } : null;
  } catch {
    return null;
  }
}

export function clearDraft(userId: string): void {
  try {
    sessionStorage.removeItem(draftKey(userId));
  } catch {
    /* storage unavailable */
  }
}

/** Removes every registration draft on this device (sign-out), including ones older builds kept in localStorage. */
export function clearAllDrafts(): void {
  for (const store of [() => sessionStorage, () => localStorage]) {
    try {
      const s = store();
      const keys = Array.from({ length: s.length }, (_, i) => s.key(i)).filter((k): k is string => !!k?.startsWith(DRAFT_PREFIX));
      keys.forEach((k) => s.removeItem(k));
    } catch {
      /* storage unavailable */
    }
  }
}
