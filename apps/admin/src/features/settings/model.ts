import { normalizeDigits } from '@sakko/web-common';

// ---- documents.limits -------------------------------------------------------------------------

export const FORMATS = [
  { key: 'jpeg', label: 'JPEG', mime: 'image/jpeg' },
  { key: 'png', label: 'PNG', mime: 'image/png' },
  { key: 'pdf', label: 'PDF', mime: 'application/pdf' },
] as const;
export const ALLOWED_MIME: readonly string[] = FORMATS.map((f) => f.mime);
export const MB = 1024 * 1024;
export const MIN_MB = 0.1;
export const MAX_MB = 50;

export const MSG_STORED_SIZE = 'حجم ذخیره‌شده نامعتبر است؛ حجم جدیدی وارد کنید';
export const MSG_SIZE = 'حجم باید عددی بین ۰٫۱ تا ۵۰ مگابایت باشد';
export const MSG_FORMAT = 'دست‌کم یک قالب مجاز باید انتخاب شود';
export const MSG_UNKNOWN_FORMAT = 'قالب نامعتبر است';

export const bytesToMb = (bytes: number): string => String(Math.round((bytes / MB) * 10) / 10);

/** Parses a user-typed MB value (Persian digits and ٫ accepted); null when not a plain number. */
export function parseMb(raw: string): number | null {
  const s = normalizeDigits(raw).trim().replace('٫', '.');
  if (!/^\d+(\.\d+)?$/.test(s)) return null;
  return Number(s);
}
export const mbToBytes = (mb: number): number => Math.round(mb * MB);

export function sizeError(raw: string): string | null {
  const mb = parseMb(raw);
  return mb === null || mb < MIN_MB || mb > MAX_MB ? MSG_SIZE : null;
}
export function formatError(mime: readonly string[]): string | null {
  if (mime.length === 0) return MSG_FORMAT;
  return mime.every((m) => ALLOWED_MIME.includes(m)) ? null : MSG_UNKNOWN_FORMAT;
}

// ---- sms.limits -------------------------------------------------------------------------------

export const MSG_TIME = 'ساعت را به‌صورت HH:MM (۲۴ ساعته) وارد کنید';
export const MSG_QUIET_ORDER = 'ساعت شروع باید قبل از ساعت پایان باشد (بازهٔ عبوری از نیمه‌شب پذیرفته نمی‌شود)';
export const MSG_CAP = 'سقف روزانه باید عدد صحیح بین ۱ تا ۵۰ باشد';

export const parseTime = (raw: string): string | null => {
  const s = normalizeDigits(raw).trim();
  return /^([01]\d|2[0-3]):[0-5]\d$/.test(s) ? s : null;
};
export function quietError(start: string, end: string): { start: string | null; end: string | null; order: string | null } {
  const s = parseTime(start);
  const e = parseTime(end);
  return {
    start: s ? null : MSG_TIME,
    end: e ? null : MSG_TIME,
    order: s && e && s >= e ? MSG_QUIET_ORDER : null,
  };
}
export function parseCap(raw: string): number | null {
  const s = normalizeDigits(raw).trim();
  if (!/^\d{1,3}$/.test(s)) return null;
  const n = Number(s);
  return n >= 1 && n <= 50 ? n : null;
}

// ---- sms.templates ----------------------------------------------------------------------------

/** The ONE place that says which {param}s each SMS template may contain (allowed, not required). */
export const SMS_PARAMS: Record<string, readonly string[]> = {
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
/** Params a template MUST contain (everything else in SMS_PARAMS is only allowed). */
export const SMS_REQUIRED: Record<string, readonly string[]> = { 'SMS-02': ['code'] };
export const SMS_MAX_LENGTH = 300;
const EMOJI = /[\p{Extended_Pictographic}\u{FE0F}\u{20E3}\u{1F1E6}-\u{1F1FF}]/u;

/** Persian error messages for a template body (empty array = valid). Only SMS_REQUIRED params are mandatory. */
export function templateErrors(code: string, text: string): string[] {
  const errors: string[] = [];
  if (text.trim() === '') return ['متن پیام نمی‌تواند خالی باشد'];
  if (text.length > SMS_MAX_LENGTH) errors.push('متن پیام نباید بیشتر از ۳۰۰ نویسه باشد');
  if (EMOJI.test(text)) errors.push('استفاده از شکلک (ایموجی) در متن پیامک مجاز نیست');
  const allowed = SMS_PARAMS[code] ?? [];
  const used = new Set<string>();
  for (const m of text.matchAll(/\{([^{}]*)\}/g)) {
    used.add(m[1]);
    const msg = `پارامتر «{${m[1]}}» برای این پیام مجاز نیست`;
    if (!allowed.includes(m[1]) && !errors.includes(msg)) errors.push(msg);
  }
  if (/[{}]/.test(text.replace(/\{[^{}]*\}/g, ''))) errors.push('آکولاد باز یا بسته بدون جفت وجود دارد');
  for (const p of SMS_REQUIRED[code] ?? []) if (!used.has(p)) errors.push(`پارامتر «{${p}}» باید در متن باشد`);
  return errors;
}

// ---- contact.info -----------------------------------------------------------------------------

export const CONTACT_FIELDS = [
  { key: 'address', label: 'نشانی', kind: 'text', max: 300 },
  { key: 'phone', label: 'تلفن', kind: 'phone', max: 20 },
  { key: 'mobile', label: 'موبایل', kind: 'phone', max: 20 },
  { key: 'email', label: 'ایمیل', kind: 'email', max: 120 },
  { key: 'hours', label: 'ساعات کاری', kind: 'text', max: 120 },
  { key: 'instagram', label: 'اینستاگرام', kind: 'url', max: 200 },
  { key: 'telegram', label: 'تلگرام', kind: 'url', max: 200 },
  { key: 'youtube', label: 'یوتیوب', kind: 'url', max: 200 },
  { key: 'aparat', label: 'آپارات', kind: 'url', max: 200 },
  { key: 'inamadUrl', label: 'نشانی اینماد', kind: 'url', max: 200 },
  { key: 'registrationNumber', label: 'شماره ثبت', kind: 'text', max: 60 },
  { key: 'introText', label: 'متن معرفی', kind: 'text', max: 1000 },
] as const;
export type ContactKey = (typeof CONTACT_FIELDS)[number]['key'];

const URL_MSG = 'نشانی کامل با http یا https وارد کنید';
export function contactError(kind: 'text' | 'phone' | 'email' | 'url', max: number, raw: string): string | null {
  const v = raw.trim();
  if (v === '') return null;
  if (v.length > max) return `حداکثر ${max} نویسه مجاز است`;
  if (kind === 'phone') return /^[0-9۰-۹٠-٩+\-() ]+$/.test(v) ? null : 'تلفن فقط می‌تواند شامل رقم، + ، - و پرانتز باشد';
  if (kind === 'email') return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v) ? null : 'ایمیل معتبر نیست';
  if (kind === 'url') {
    try {
      const u = new URL(v);
      return (u.protocol === 'http:' || u.protocol === 'https:') && u.hostname !== '' && !u.username && !u.password && !/\s/.test(v)
        ? null
        : URL_MSG;
    } catch {
      return URL_MSG;
    }
  }
  return null;
}

// ---- app.versionPolicy ------------------------------------------------------------------------

export const MSG_BUILD = 'شمارهٔ ساخت باید عدد صحیح و ناکمتر از صفر باشد';
export function parseBuild(raw: string): number | null {
  const s = normalizeDigits(raw).trim();
  if (!/^\d{1,9}$/.test(s)) return null;
  return Number(s);
}
