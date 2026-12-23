/** Jalali ↔ Gregorian for plain calendar days (`YYYY-MM-DD`). Arithmetic runs in UTC so no time zone shifts a day. */
import { toAsciiDigits } from './normalize';

const DAY = 86_400_000;
const fmt = new Intl.DateTimeFormat('en-u-ca-persian', { year: 'numeric', month: 'numeric', day: 'numeric', timeZone: 'UTC' });

export interface JalaliDate {
  y: number;
  m: number;
  d: number;
}

export function toJalali(iso: string): JalaliDate {
  const p = Object.fromEntries(fmt.formatToParts(new Date(`${iso}T12:00:00Z`)).map((x) => [x.type, x.value]));
  return { y: Number(p.year), m: Number(p.month), d: Number(p.day) };
}

/** Null when the day does not exist (e.g. 30 Esfand of a common year). */
export function fromJalali({ y, m, d }: JalaliDate): string | null {
  if (![y, m, d].every(Number.isInteger) || y < 1200 || y > 1600 || m < 1 || m > 12 || d < 1 || d > 31) return null;
  // Nowruz is 19–22 March; start from the 20th and look a few days around it.
  const guess = Date.UTC(y + 621, 2, 20) + ((m <= 7 ? (m - 1) * 31 : (m - 7) * 30 + 186) + d - 1) * DAY;
  for (const off of [0, 1, -1, 2, -2]) {
    const iso = new Date(guess + off * DAY).toISOString().slice(0, 10);
    const j = toJalali(iso);
    if (j.y === y && j.m === m && j.d === d) return iso;
  }
  return null;
}

/** A typed Jalali date (`۱۳۹۲/۴/۷`, any digits, `/`, `-` or `.`) as `YYYY-MM-DD`; null when it is not one. */
export function parseJalali(text: string): string | null {
  const x = /^\s*(\d{4})\s*[/\-.]\s*(\d{1,2})\s*[/\-.]\s*(\d{1,2})\s*$/.exec(toAsciiDigits(text));
  return x ? fromJalali({ y: Number(x[1]), m: Number(x[2]), d: Number(x[3]) }) : null;
}

/** `1392/04/07` in ASCII digits. */
export function formatJalali(iso: string): string {
  const { y, m, d } = toJalali(iso);
  return `${y}/${String(m).padStart(2, '0')}/${String(d).padStart(2, '0')}`;
}
