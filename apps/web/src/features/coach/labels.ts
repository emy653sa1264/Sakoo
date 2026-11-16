import type { AttendanceStatus } from '@seko/shared';
import { faNum } from '@/lib/format';

/** Weekday 0 = Saturday (Tehran week), as stored by the API. */
export const WEEKDAYS = ['شنبه', 'یکشنبه', 'دوشنبه', 'سه‌شنبه', 'چهارشنبه', 'پنجشنبه', 'جمعه'] as const;
export const WEEKDAY_SHORT = ['ش', 'ی', 'د', 'س', 'چ', 'پ', 'ج'] as const;

export const ATTENDANCE_LABEL: Record<AttendanceStatus, string> = { present: 'حاضر', absent: 'غایب', late: 'تأخیر' };

/** Today's date in Tehran as `YYYY-MM-DD` (the API's session date format). */
export function tehranToday(now = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Tehran', year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
}

/** `۱۶:۰۰ تا ۱۷:۳۰` */
export const faRange = (start: string, end: string) => `${faNum(start)} تا ${faNum(end)}`;

/** «شنبه و دوشنبه · ۱۶:۰۰» style schedule summary. */
export function scheduleSummary(schedule: { weekday: number; start: string; end: string }[]): string {
  if (!schedule.length) return '';
  const days = [...schedule].sort((a, b) => a.weekday - b.weekday);
  const sameTime = days.every((d) => d.start === days[0].start && d.end === days[0].end);
  if (sameTime) return `${days.map((d) => WEEKDAYS[d.weekday]).join('، ')} · ${faRange(days[0].start, days[0].end)}`;
  return days.map((d) => `${WEEKDAYS[d.weekday]} ${faNum(d.start)}`).join('، ');
}
