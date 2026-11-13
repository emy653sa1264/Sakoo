import type { SmsCode } from '../settings/setting-schemas';

/** Tehran is a FIXED +03:30 (no DST since 2022, no tz database). */
export const TEHRAN_OFFSET_MS = 210 * 60_000;
const DAY_MS = 86_400_000;

export interface QuietWindow {
  start: string; // HH:mm, the SEND window start
  end: string; // HH:mm, exclusive
}
export const DEFAULT_WINDOW: QuietWindow = { start: '08:00', end: '22:00' };

const minutesOf = (hhmm: string): number => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5));

/** OTP is always immediate; everything else is sent inside the window, else at the next window start. */
export function decideSchedule(code: SmsCode, now: Date, window: QuietWindow = DEFAULT_WINDOW): { sendAt: Date } {
  if (code === 'SMS-02') return { sendAt: now };
  const local = now.getTime() + TEHRAN_OFFSET_MS;
  const dayStart = Math.floor(local / DAY_MS) * DAY_MS;
  const minute = (local - dayStart) / 60_000;
  const start = minutesOf(window.start);
  const end = minutesOf(window.end);
  if (minute >= start && minute < end) return { sendAt: now };
  const startMs = dayStart + start * 60_000 - TEHRAN_OFFSET_MS;
  return { sendAt: new Date(minute < start ? startMs : startMs + DAY_MS) };
}

/** YYYY-MM-DD of the Tehran calendar day (cap bucket). */
export function tehranDayKey(now: Date): string {
  return new Date(now.getTime() + TEHRAN_OFFSET_MS).toISOString().slice(0, 10);
}

/** `{name}` substitution in one pass. A missing param is an error, never a blank. */
export function renderTemplate(code: SmsCode, template: string, params: Record<string, string>): string {
  return template.replace(/\{([A-Za-z]+)\}/g, (_m, name: string) => {
    if (!Object.prototype.hasOwnProperty.call(params, name)) throw new Error(`${code}: missing template param ${name}`);
    return params[name];
  });
}
