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
  certificatePrefix: z.string().regex(/^[A-Z]{2,4}-[A-Z0-9]{1,6}$/, 'پیشوند گواهی معتبر نیست.'),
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

/** Canonical certificate code (uppercase, ASCII digits, plain dashes) or null when malformed. */
export function normalizeCertificateCode(raw: string): string | null {
  const s = toAsciiDigits(raw).replace(/[‐-―−]/g, '-').replace(/\s+/g, '').toUpperCase();
  return CODE_RE.test(s) ? s : null;
}

export function formatCertificateCode(prefix: string, seq: number): string {
  return `${prefix}-${String(seq).padStart(4, '0')}`;
}
