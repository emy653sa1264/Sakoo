import { z } from 'zod';
import { digitsSchema, mobileSchema } from './validators';
import { normalizePersianText, toAsciiDigits } from './normalize';

/** Professional clubs (کلوب حرفه‌ای‌ها), certificates, and sport clubs (باشگاه) run by club managers. */

const text = (min: number, max: number) => z.string().transform(normalizePersianText).pipe(z.string().min(min).max(max));
const id = z.string().min(1);
const REASON_MESSAGE = 'دلیل را حداقل در ۱۰ کاراکتر بنویسید.';

export const CertificateStatus = { Active: 'active', Revoked: 'revoked' } as const;
export type CertificateStatus = (typeof CertificateStatus)[keyof typeof CertificateStatus];

const proClubFields = {
  slug: z.string().regex(/^[a-z0-9-]{1,40}$/, 'شناسه نشانی فقط حروف کوچک انگلیسی، عدد و خط تیره.'),
  title: text(2, 80),
  englishTitle: z.string().trim().max(80).optional(),
  description: text(10, 2000),
  /** Membership fee in Toman. */
  fee: z.number().int().min(0).max(1_000_000_000),
  /** e.g. `SK-180` → certificates `SK-180-0427`. */
  certificatePrefix: z.string().regex(/^[A-Z]{2,4}-[A-Za-z0-9]{1,6}$/, 'پیشوند گواهی معتبر نیست.'),
  /** Achievement level written on the certificate, e.g. «اسپلیت کامل ۱۸۰ درجه». */
  level: text(2, 80),
  requirements: z.array(text(2, 200)).max(10),
  videoStandards: z.array(text(2, 200)).max(10),
  reviewDays: z.number().int().min(1).max(60),
  published: z.boolean(),
};
export const ProClubInput = z.object({
  ...proClubFields,
  requirements: proClubFields.requirements.default([]),
  videoStandards: proClubFields.videoStandards.default([]),
  reviewDays: proClubFields.reviewDays.default(7),
  published: proClubFields.published.default(false),
});
export type ProClubInput = z.infer<typeof ProClubInput>;
/** Built from the fields without defaults: zod applies `.default()` even inside `.partial()`. */
export const ProClubPatch = z.object(proClubFields).partial().refine((v) => Object.keys(v).length > 0, 'هیچ تغییری ارسال نشده است.');

/** Names are required only when the account has none yet (they go on the certificate). */
export const ClubJoinInput = z.object({ disciplineId: id, firstName: text(2, 80).optional(), lastName: text(2, 80).optional() });
export const ClubPaymentVerifyInput = z.object({ trackId: z.string().min(1).max(100) });
export const ClubVideoInput = z.object({ fileId: id });

const score = z.number().int().min(0).max(10);
export const ClubReviewInput = z
  .object({
    decision: z.enum(['approve', 'reject', 'correction']),
    /** Board 07: judges check angle, stability and unassisted execution (0–10 each). */
    scores: z.object({ angle: score, stability: score, unassisted: score }).partial().optional(),
    feedback: z.string().trim().max(1000).optional(),
  })
  .refine((v) => v.decision === 'approve' || (v.feedback?.length ?? 0) >= 10, { message: REASON_MESSAGE, path: ['feedback'] });
export type ClubReviewInput = z.infer<typeof ClubReviewInput>;

/** Judges panel (p28): the admin assigns exactly three judges per submission and approves each evaluation. */
export const JUDGES_PER_PANEL = 3;
const judgeFee = z.number().int('مبلغ باید عدد صحیح باشد.').min(0).max(1_000_000_000);
/** `mobile` links the judge to an existing account (the fee is paid to that wallet); `fee` overrides the default fee in Toman. */
export const JudgeInput = z.object({ name: text(2, 80), mobile: mobileSchema.optional(), fee: judgeFee.optional() });
export const JudgePatch = z
  .object({ name: text(2, 80), active: z.boolean(), mobile: mobileSchema.nullable(), fee: judgeFee.nullable() })
  .partial()
  .refine((v) => Object.keys(v).length > 0, 'هیچ تغییری ارسال نشده است.');
/** Platform-wide default fee per approved evaluation (Toman). */
export const JudgeSettingsPatch = z.object({ defaultFee: judgeFee });
export const ClubJudgesAssignInput = z.object({
  judgeIds: z
    .array(id)
    .length(JUDGES_PER_PANEL, 'دقیقاً سه داور انتخاب کنید.')
    .refine((a) => new Set(a).size === a.length, 'یک داور را نمی‌توان دو بار انتخاب کرد.'),
});
/** A judge's evaluation (recorded by the admin on the judge's behalf): same shape as the direct review. */
export const ClubEvaluationInput = ClubReviewInput;
export const ClubEvaluationApprovalInput = z
  .object({ decision: z.enum(['approve', 'reject']), note: z.string().trim().max(500).optional() })
  .refine((v) => v.decision === 'approve' || (v.note?.length ?? 0) >= 10, { message: REASON_MESSAGE, path: ['note'] });

/** Student appeal against a rejected video (p28). */
export const ClubAppealStatus = { Pending: 'pending', Upheld: 'upheld', Denied: 'denied' } as const;
export type ClubAppealStatus = (typeof ClubAppealStatus)[keyof typeof ClubAppealStatus];
export const ClubAppealInput = z.object({ reason: z.string().trim().min(10, REASON_MESSAGE).max(1000) });
export const ClubAppealDecisionInput = z
  .object({ decision: z.enum(['uphold', 'deny']), note: z.string().trim().max(1000).optional() })
  .refine((v) => v.decision === 'uphold' || (v.note?.length ?? 0) >= 10, { message: REASON_MESSAGE, path: ['note'] });

export const CertificateRevokeInput = z.object({ reason: z.string().trim().min(10, REASON_MESSAGE).max(500) });

export const SportClubProfileInput = z.object({
  name: text(2, 80),
  provinceId: id,
  cityId: id,
  address: text(0, 200).optional(),
  phone: z.string().transform(toAsciiDigits).pipe(z.string().regex(/^0\d{9,10}$/, 'شماره تماس معتبر نیست.')).optional(),
  disciplines: z.array(id).min(1).max(10),
  description: text(0, 1000).optional(),
});
export type SportClubProfileInput = z.infer<typeof SportClubProfileInput>;
export const AddClubCoachInput = z.object({ coachCode: digitsSchema(4) });

const CODE_RE = /^[A-Z]{2,4}-[A-Z0-9]{1,6}-\d{4,8}$/;
/** Standard: SITE-CLUB-NATIONALID-JALALIYEAR (SK-k180-2280455322-1405); `-2`, `-3`… only for a second certificate of one person in the same club and year. */
const STANDARD_CODE_RE = /^[A-Z]{2,4}-[A-Z0-9]{1,6}-\d{10}-\d{4}(-\d{1,3})?$/;

/** Canonical certificate code (uppercase, ASCII digits, plain dashes) or null when malformed. */
export function normalizeCertificateCode(raw: string): string | null {
  const s = toAsciiDigits(raw).replace(/[‐-―−]/g, '-').replace(/\s+/g, '').toUpperCase();
  return CODE_RE.test(s) || STANDARD_CODE_RE.test(s) ? s : null;
}

export function formatCertificateCode(prefix: string, seq: number): string {
  return `${prefix}-${String(seq).padStart(4, '0')}`;
}

/**
 * Club certificate number: site id, club short title, national id, Jalali year of issue, joined by dashes.
 * `prefix` is the club certificate prefix (`SK-k180` = site `SK` + club `k180`); `nth` > 1 adds a `-n` suffix.
 */
export function buildCertificateCode(prefix: string, nationalId: string, jalaliYear: number, nth = 1): string {
  const [site, ...club] = prefix.split('-');
  return `${site}-${club.join('-')}-${toAsciiDigits(nationalId)}-${jalaliYear}${nth > 1 ? `-${nth}` : ''}`;
}

/* ---------- certificate templates (admin) ---------- */

export const CertificatePresets = ['classic', 'royal', 'modern'] as const;
export type CertificatePreset = (typeof CertificatePresets)[number];
export const CERTIFICATE_PRESET_LABEL: Record<CertificatePreset, string> = { classic: 'کلاسیک', royal: 'سلطنتی', modern: 'مدرن' };

export const IndicatorTypes = ['number', 'text', 'angle'] as const;
export type IndicatorType = (typeof IndicatorTypes)[number];
export const INDICATOR_TYPE_LABEL: Record<IndicatorType, string> = { number: 'عدد', text: 'متن', angle: 'زاویه (درجه)' };

const hexColor = z.string().regex(/^#[0-9a-fA-F]{6}$/, 'رنگ را به شکل #1A2B3C وارد کنید.');

/** One measured value shown on the certificate, e.g. «تعداد روپایی موفق». `key` is stable (values are stored under it). */
export const CertificateIndicator = z.object({
  key: z.string().regex(/^[a-z][a-z0-9_]{0,29}$/, 'کلید فقط حروف کوچک انگلیسی، عدد و زیرخط.'),
  label: text(2, 40),
  type: z.enum(IndicatorTypes),
  unit: text(1, 12).optional(),
  order: z.number().int().min(0).max(100),
});
export type CertificateIndicator = z.infer<typeof CertificateIndicator>;

const templateFields = {
  preset: z.enum(CertificatePresets),
  primaryColor: hexColor,
  accentColor: hexColor,
  /** A photo-kind file id; the API publishes it so the public verify page can show it. */
  logoFileId: id.nullable(),
  heading: text(2, 60),
  bodyText: text(0, 300),
  indicators: z
    .array(CertificateIndicator)
    .max(12)
    .refine((l) => new Set(l.map((i) => i.key)).size === l.length, 'کلید شاخص‌ها نباید تکراری باشد.'),
};
export const CertificateTemplateInput = z.object({
  clubId: id,
  disciplineId: id,
  preset: templateFields.preset.default('classic'),
  primaryColor: templateFields.primaryColor.default('#1E3A8A'),
  accentColor: templateFields.accentColor.default('#E8A317'),
  logoFileId: templateFields.logoFileId.default(null),
  heading: templateFields.heading.default('گواهی رسمی دستاورد'),
  bodyText: templateFields.bodyText.default(''),
  indicators: templateFields.indicators.default([]),
});
export type CertificateTemplateInput = z.infer<typeof CertificateTemplateInput>;
export const CertificateTemplatePatch = z.object(templateFields).partial().refine((v) => Object.keys(v).length > 0, 'هیچ تغییری ارسال نشده است.');
export type CertificateTemplatePatch = z.infer<typeof CertificateTemplatePatch>;

/** Theme snapshotted onto a certificate. */
export interface CertificateTheme {
  preset: CertificatePreset;
  primaryColor: string;
  accentColor: string;
  logoFileId?: string;
  heading: string;
  bodyText?: string;
}
/** Indicator + the value captured at issue time (number for number/angle, string for text). */
export interface CertificateIndicatorValue {
  key: string;
  label: string;
  type: IndicatorType;
  unit?: string;
  value: number | string;
}

/** Issue body: values keyed by indicator key. All optional; a given value must fit the indicator's type. */
export const CertificateIssueInput = z.object({
  indicatorValues: z.record(z.string().max(30), z.union([z.number(), z.string().max(200)])).default({}),
});
export type CertificateIssueInput = z.infer<typeof CertificateIssueInput>;

/** Checks `raw` against `ind`; returns the cleaned value or an error message. */
export function checkIndicatorValue(ind: Pick<CertificateIndicator, 'type' | 'label'>, raw: unknown): { value: number | string } | { error: string } {
  if (ind.type === 'text') {
    const s = typeof raw === 'string' ? normalizePersianText(raw) : '';
    return s.length >= 1 && s.length <= 100 ? { value: s } : { error: `«${ind.label}» را (حداکثر ۱۰۰ نویسه) وارد کنید.` };
  }
  const str = toAsciiDigits(String(raw ?? '')).trim();
  const n = typeof raw === 'number' ? raw : str === '' ? NaN : Number(str);
  if (!Number.isFinite(n)) return { error: `«${ind.label}» باید عدد باشد.` };
  if (ind.type === 'angle') return n >= 0 && n <= 360 ? { value: n } : { error: `«${ind.label}» باید بین ۰ تا ۳۶۰ درجه باشد.` };
  return n >= 0 && n <= 1_000_000 ? { value: n } : { error: `«${ind.label}» باید عددی بین ۰ تا ۱٬۰۰۰٬۰۰۰ باشد.` };
}
