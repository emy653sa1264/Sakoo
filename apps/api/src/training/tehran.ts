/** Asia/Tehran calendar helpers (fixed +03:30; Iran dropped DST in 2022). Weekday 0 = Saturday. */
export const TEHRAN_OFFSET_MS = 3.5 * 3_600_000;
const DAY = 86_400_000;

/** Tehran calendar date (YYYY-MM-DD) of an instant. */
export function tehranDate(at: Date = new Date()): string {
  return new Date(at.getTime() + TEHRAN_OFFSET_MS).toISOString().slice(0, 10);
}

export function addDays(date: string, n: number): string {
  return new Date(Date.parse(`${date}T00:00:00Z`) + n * DAY).toISOString().slice(0, 10);
}

/** Persian week: Saturday = 0 … Friday = 6. */
export function weekdayOf(date: string): number {
  return (new Date(`${date}T00:00:00Z`).getUTCDay() + 1) % 7;
}

/** The instant `HH:MM` on a Tehran calendar date. */
export function tehranInstant(date: string, time: string): Date {
  return new Date(Date.parse(`${date}T${time}:00Z`) - TEHRAN_OFFSET_MS);
}

/** Start (inclusive) of the Tehran week (Saturday) containing `date`. */
export function weekStart(date: string): string {
  return addDays(date, -weekdayOf(date));
}

const persian = new Intl.DateTimeFormat('en-u-ca-persian', { year: 'numeric', month: 'numeric', day: 'numeric', timeZone: 'UTC' });

/** Jalali year / month (1-12) / day of a Tehran calendar date. */
export function jalali(date: string): { y: number; m: number; d: number } {
  const parts = Object.fromEntries(persian.formatToParts(new Date(`${date}T12:00:00Z`)).map((p) => [p.type, p.value]));
  return { y: Number(parts.year), m: Number(parts.month), d: Number(parts.day) };
}

export const JALALI_MONTHS = ['فروردین', 'اردیبهشت', 'خرداد', 'تیر', 'مرداد', 'شهریور', 'مهر', 'آبان', 'آذر', 'دی', 'بهمن', 'اسفند'];

/** First day (Tehran calendar date) of the Jalali month `back` months before the month of `date`. */
export function jalaliMonthStart(date: string, back = 0): string {
  let start = addDays(date, 1 - jalali(date).d);
  for (let i = 0; i < back; i++) start = addDays(start, -jalali(addDays(start, -1)).d);
  return start;
}

export const isValidDate = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(`${s}T00:00:00Z`)) && addDays(s, 0) === s;
