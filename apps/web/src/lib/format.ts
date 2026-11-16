/**
 * Persian display formatting. UI digits are always Persian; money is Toman integers;
 * dates are Jalali in Asia/Tehran.
 */

import { toAsciiDigits } from '@seko/shared';

const FA_DIGITS ='۰۱۲۳۴۵۶۷۸۹';
const TZ = 'Asia/Tehran';

/** Latin / Arabic-Indic digits → Persian; `.` between digits → `٫`; `-` before a digit → `−`. */
export function faNum(v: number | string): string {
  const s = typeof v === 'number' ? (Number.isFinite(v) ? String(v) : '') : v;
  return s
    .replace(/(\d)\.(?=\d)/g, '$1٫')
    .replace(/(^|[^\w])-(?=\d)/g, '$1−')
    .replace(/[0-9]/g, (d) => FA_DIGITS[+d])
    .replace(/[٠-٩]/g, (d) => FA_DIGITS[d.charCodeAt(0) - 0x0660]);
}

/**
 * A number typed by the user: Persian, Arabic-Indic or Latin digits, thousands separators (`٬ , space`) and a
 * decimal mark (`٫` or `.`). NaN for empty or anything else. Every numeric input parses through this.
 */
export function parseFaNumber(input: string): number {
  const s = toAsciiDigits(input).replace(/[٬,\s]/g, '').replace('٫', '.');
  return /^\d+(\.\d+)?$/.test(s) ? Number(s) : NaN;
}

function group(n: number): string {
  const sign = n < 0 ? '-' : '';
  const digits = String(Math.abs(Math.round(n)));
  return sign + digits.replace(/\B(?=(\d{3})+(?!\d))/g, '٬');
}

/** `490000` → `۴۹۰٬۰۰۰ تومان` */
export function faMoney(toman: number): string {
  return `${faNum(group(toman))} تومان`;
}

/** `48600000` → `۴۸٫۶ میلیون تومان` */
export function faMillions(toman: number): string {
  const m = Math.round((toman / 1_000_000) * 10) / 10;
  return `${faNum(m)} میلیون تومان`;
}

/** Integer with grouping, Persian digits: `1250` → `۱٬۲۵۰`. */
export function faInt(n: number): string {
  return faNum(group(n));
}

/** `92` → `۹۲٪` (one decimal max). */
export function faPercent(n: number): string {
  return `${faNum(Math.round(n * 10) / 10)}٪`;
}

/** Bytes → `۱٫۲ مگابایت` / `۳۰۰ کیلوبایت`. */
export function faFileSize(bytes: number): string {
  if (bytes >= 1024 * 1024) return `${faNum(Math.round((bytes / 1024 / 1024) * 10) / 10)} مگابایت`;
  return `${faNum(Math.max(1, Math.round(bytes / 1024)))} کیلوبایت`;
}

function toDate(d: Date | string): Date {
  return d instanceof Date ? d : new Date(d);
}

function parts(d: Date, opts: Intl.DateTimeFormatOptions) {
  const out: Record<string, string> = {};
  for (const p of new Intl.DateTimeFormat('fa-IR-u-ca-persian', { timeZone: TZ, ...opts }).formatToParts(d)) {
    out[p.type] = p.value;
  }
  return out;
}

/** Jalali date. long → `۲۵ آبان ۱۴۰۵`, short → `۱۴۰۵/۰۸/۲۵`. */
export function faDate(d: Date | string, style: 'long' | 'short' = 'long'): string {
  const date = toDate(d);
  if (Number.isNaN(date.getTime())) return '';
  if (style === 'short') {
    const p = parts(date, { year: 'numeric', month: '2-digit', day: '2-digit' });
    return faNum(`${p.year}/${p.month}/${p.day}`);
  }
  const p = parts(date, { year: 'numeric', month: 'long', day: 'numeric' });
  return faNum(`${p.day} ${p.month} ${p.year}`);
}

/** `دوشنبه ۲۵ آبان ۱۴۰۵` */
export function faWeekdayDate(d: Date | string): string {
  const date = toDate(d);
  if (Number.isNaN(date.getTime())) return '';
  const p = parts(date, { weekday: 'long' });
  return `${p.weekday} ${faDate(date)}`;
}

/** `۱۴:۳۰` in Tehran time. */
export function faTime(d: Date | string): string {
  const p = parts(toDate(d), { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
  return faNum(`${p.hour}:${p.minute}`);
}

const UNITS: [seconds: number, name: string, ezafe: boolean][] = [
  [365 * 86400, 'سال', false],
  [30 * 86400, 'ماه', false],
  [7 * 86400, 'هفته', true],
  [86400, 'روز', false],
  [3600, 'ساعت', false],
  [60, 'دقیقه', true],
];

/** `۳ روز پیش`, `۴۰ دقیقهٔ دیگر`, `همین حالا`. */
export function faRelative(d: Date | string, now: Date = new Date()): string {
  const diff = Math.round((toDate(d).getTime() - now.getTime()) / 1000);
  const abs = Math.abs(diff);
  if (abs < 45) return 'همین حالا';
  for (const [sec, name, ezafe] of UNITS) {
    if (abs >= sec || sec === 60) {
      const n = Math.max(1, Math.round(abs / sec));
      return diff < 0 ? `${faNum(n)} ${name} پیش` : `${faNum(n)} ${name}${ezafe ? 'ٔ' : ''} دیگر`;
    }
  }
  return 'همین حالا';
}
