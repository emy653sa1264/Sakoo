import { z } from 'zod';
import { normalizeDigits } from '../common/input-rules';

export const MB = 1_048_576;

export const DOCUMENT_TYPES = [
  'profile_photo', 'national_card', 'coaching_certificate', 'education_certificate', 'club_license',
  'club_stamp', 'establishment_notice', 'representative_letter', 'referee_certificate', 'other',
] as const;
export type DocumentType = (typeof DOCUMENT_TYPES)[number];

export const ALLOWED_MIME = ['image/jpeg', 'image/png', 'application/pdf'] as const;
export const MIN_DOC_BYTES = 102_400; // 0.1 MB
export const MAX_DOC_BYTES = 52_428_800; // 50 MB

export const SMS_CODES = [
  'SMS-01', 'SMS-02', 'SMS-03', 'SMS-04', 'SMS-05', 'SMS-06', 'SMS-07', 'SMS-08',
  'SMS-09', 'SMS-10', 'SMS-11', 'SMS-12', 'SMS-13', 'SMS-14', 'SMS-15',
] as const;
export type SmsCode = (typeof SMS_CODES)[number];

/** The ONLY parameters a template may use, per code (docs/v1.1/13). Senders substitute exactly these. */
export const SMS_PARAMS: Record<SmsCode, readonly string[]> = {
  'SMS-01': ['code'],
  'SMS-02': ['code'],
  'SMS-03': [],
  'SMS-04': ['reason'],
  'SMS-05': ['type', 'code'],
  'SMS-06': ['id'],
  'SMS-07': ['id'],
  'SMS-08': ['id'],
  'SMS-09': ['month', 'amount'],
  'SMS-10': ['id', 'amount'],
  'SMS-11': ['id', 'code'],
  'SMS-12': ['code'],
  'SMS-13': [],
  'SMS-14': [],
  'SMS-15': ['period', 'amount'],
};
/** Parameters a template MUST contain (the OTP is useless without its code). */
export const SMS_REQUIRED_PARAMS: Partial<Record<SmsCode, readonly string[]>> = { 'SMS-02': ['code'] };

export const SMS_MAX_LENGTH = 300;
export const CONTACT_MAX_LENGTH = 300;
export const EMAIL_MAX_LENGTH = 254;
export const MAX_BUILD = 2_000_000_000;

export const SETTING_KEYS = [
  'documents.limits', 'otp.limits', 'sms.limits', 'sms.templates', 'contact.info', 'app.versionPolicy',
] as const;
export type SettingKey = (typeof SETTING_KEYS)[number];
export const READ_ONLY_KEYS: readonly SettingKey[] = ['otp.limits'];
export const PUBLIC_KEYS = ['documents.limits', 'contact.info', 'app.versionPolicy'] as const satisfies readonly SettingKey[];

// Emoji incl. ZWJ (200D) sequences, flags (regional indicators), VS16 (FE0F), keycap (20E3), tag characters (E0020-E007F) and skin-tone modifiers (1F3FB-1F3FF). All written as escapes: no invisible literals.
const EMOJI_RE = /[\p{Extended_Pictographic}\p{Regional_Indicator}\u200D\uFE0F\u20E3\u{E0020}-\u{E007F}\u{1F3FB}-\u{1F3FF}]/u;

/** null = fine, otherwise a generic reason code (never the offending text). */
export function templateProblem(code: SmsCode, text: string): string | null {
  if (text.length === 0) return 'empty';
  if (text.length > SMS_MAX_LENGTH) return 'too_long';
  if (EMOJI_RE.test(text)) return 'emoji';
  const allowed = SMS_PARAMS[code];
  const used = new Set<string>();
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (ch === '}') return 'unbalanced';
    if (ch !== '{') continue;
    const end = text.indexOf('}', i);
    if (end < 0) return 'unbalanced';
    const name = text.slice(i + 1, end);
    if (!/^[A-Za-z]+$/.test(name)) return 'bad_placeholder'; // {{x}}, { x }, nested, empty
    if (!allowed.includes(name)) return 'unknown_param';
    used.add(name);
    i = end;
  }
  for (const req of SMS_REQUIRED_PARAMS[code] ?? []) if (!used.has(req)) return 'missing_param';
  return null;
}

const strictRecord = <K extends string, V extends z.ZodType>(keys: readonly K[], value: V) =>
  z.strictObject(Object.fromEntries(keys.map((k) => [k, value])) as Record<K, V>);

const mimeList = z
  .array(z.enum(ALLOWED_MIME))
  .min(1)
  .refine((a) => new Set(a).size === a.length, { message: 'duplicate' })
  .transform((a) => ALLOWED_MIME.filter((m) => a.includes(m))); // canonical order

const documentLimit = z.strictObject({
  maxBytes: z.number().int().min(MIN_DOC_BYTES).max(MAX_DOC_BYTES),
  mime: mimeList,
});

const HHMM_RE = /^([01]\d|2[0-3]):[0-5]\d$/;
const hhmm = z.string().regex(HHMM_RE);

const smsLimits = z
  .strictObject({
    quietHours: z.strictObject({ start: hhmm, end: hhmm }),
    perTemplate: strictRecord(SMS_CODES, z.strictObject({ enabled: z.boolean(), dailyCap: z.number().int().min(1).max(50) })),
  })
  .superRefine((v, ctx) => {
    const { start, end } = v.quietHours;
    if (HHMM_RE.test(start) && HHMM_RE.test(end) && start >= end) ctx.addIssue({ code: 'custom', path: ['quietHours'], message: 'order' });
  });

const smsTemplates = z
  .strictObject(Object.fromEntries(SMS_CODES.map((c) => [c, z.string()])) as Record<SmsCode, z.ZodString>)
  .transform((v) => Object.fromEntries(SMS_CODES.map((c) => [c, v[c].trim().normalize('NFC')])) as Record<SmsCode, string>)
  .superRefine((v, ctx) => {
    for (const c of SMS_CODES) if (templateProblem(c, v[c])) ctx.addIssue({ code: 'custom', path: [c], message: 'template' });
  });

const text = z.string().trim().max(CONTACT_MAX_LENGTH);
const url = text.refine((s) => {
  if (s === '') return true;
  try {
    const u = new URL(s);
    return (u.protocol === 'http:' || u.protocol === 'https:') && u.hostname !== '' && u.username === '' && u.password === '';
  } catch {
    return false;
  }
}, { message: 'url' });
const phone = z.string().trim().max(CONTACT_MAX_LENGTH).transform(normalizeDigits).refine((s) => /^[0-9+\-() ]*$/.test(s), { message: 'phone' });
const email = text.refine((s) => s === '' || (s.length <= EMAIL_MAX_LENGTH && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s)), { message: 'email' });

const contactInfo = z.strictObject({
  address: text, phone, mobile: phone, email, hours: text,
  instagram: url, telegram: url, youtube: url, aparat: url, inamadUrl: url,
  registrationNumber: text, introText: text,
});

const posInt = z.number().int().min(0);
const otpLimits = z.strictObject({
  codeLength: posInt, ttlSeconds: posInt, resendCooldownSeconds: posInt, maxRequestsPerDay: posInt,
  maxAttemptsPerCode: posInt, ipRequestsPerHour: posInt, ipVerifyPerHour: posInt, failedVerifiesPerIpMobilePer24h: posInt,
});

export const SETTING_SCHEMAS = {
  'documents.limits': strictRecord(DOCUMENT_TYPES, documentLimit),
  'otp.limits': otpLimits,
  'sms.limits': smsLimits,
  'sms.templates': smsTemplates,
  'contact.info': contactInfo,
  'app.versionPolicy': z.strictObject({ minSupportedBuild: z.number().int().min(0).max(MAX_BUILD) }),
} as const satisfies Record<SettingKey, z.ZodType>;

export type SettingValue<K extends SettingKey> = z.output<(typeof SETTING_SCHEMAS)[K]>;
export type SettingValueMap = { [K in SettingKey]: SettingValue<K> };

export const isSettingKey = (k: string): k is SettingKey => (SETTING_KEYS as readonly string[]).includes(k);
