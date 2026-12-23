import { CalendarDays, ChevronLeft, ChevronRight } from 'lucide-react';
import { useState } from 'react';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { faNum } from '@/lib/format';
import { cn } from '@/lib/utils';

/* Dates are Tehran calendar days as `YYYY-MM-DD`; arithmetic runs at UTC noon so DST never shifts a day. */

const noon = (iso: string) => new Date(`${iso}T12:00:00Z`);
export const shiftDay = (iso: string, days: number) => {
  const d = noon(iso);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
};
const numParts = new Intl.DateTimeFormat('en-US-u-ca-persian', { timeZone: 'UTC', year: 'numeric', month: 'numeric', day: 'numeric' });
/** Jalali year / month / day of a Tehran day. */
export function jalaliOf(iso: string) {
  const p = Object.fromEntries(numParts.formatToParts(noon(iso)).map((x) => [x.type, x.value]));
  return { y: Number(p.year), m: Number(p.month), d: Number(p.day) };
}
const monthName = new Intl.DateTimeFormat('fa-IR-u-ca-persian', { timeZone: 'UTC', month: 'long' });
const monthLabel = (iso: string) => `${monthName.format(noon(iso))} ${faNum(String(jalaliOf(iso).y))}`;
/** 0 = شنبه … 6 = جمعه (the Iranian week starts on Saturday). */
const weekdayIndex = (iso: string) => (noon(iso).getUTCDay() + 1) % 7;
const WEEKDAYS = ['شنبه', 'یکشنبه', 'دوشنبه', 'سه‌شنبه', 'چهارشنبه', 'پنجشنبه', 'جمعه'];
const WEEKDAYS_SHORT = ['ش', 'ی', 'د', 'س', 'چ', 'پ', 'ج'];

const weekStart = (iso: string) => shiftDay(iso, -weekdayIndex(iso));
const monthStart = (iso: string) => shiftDay(iso, 1 - jalaliOf(iso).d);
function monthDays(iso: string): string[] {
  const first = monthStart(iso);
  const { m } = jalaliOf(first);
  const days: string[] = [];
  for (let d = first; jalaliOf(d).m === m; d = shiftDay(d, 1)) days.push(d);
  return days;
}
const fullLabel = (iso: string) => `${WEEKDAYS[weekdayIndex(iso)]} ${faNum(String(jalaliOf(iso).d))} ${monthLabel(iso)}`;

export interface JalaliDayPickerProps {
  value: string;
  onChange: (iso: string) => void;
  /** Today in Tehran (`YYYY-MM-DD`). */
  today: string;
  /** Last selectable day (e.g. today for attendance); later days are disabled. */
  max?: string;
}

/**
 * Day picker for Persian users: a week strip (one tap for any day this week), week arrows, a month calendar behind
 * the month name (two taps for any date) and «امروز».
 */
export function JalaliDayPicker({ value, onChange, today, max }: JalaliDayPickerProps) {
  const [open, setOpen] = useState(false);
  const week = Array.from({ length: 7 }, (_, i) => shiftDay(weekStart(value), i));
  const tooLate = (iso: string) => !!max && iso > max;
  const pick = (iso: string) => !tooLate(iso) && onChange(iso);
  const nextWeek = shiftDay(weekStart(value), 7);

  return (
    <div className="rounded-card border border-line/70 bg-white p-3">
      <div className="mb-3 flex items-center justify-between gap-2">
        <Popover open={open} onOpenChange={setOpen}>
          <PopoverTrigger
            className="inline-flex h-9 items-center gap-1.5 rounded-control px-2 text-[15px] font-bold text-ink hover:bg-surface focus-visible:ring-3 focus-visible:ring-primary/30 focus-visible:outline-none"
            aria-label={`انتخاب تاریخ — ${fullLabel(value)}`}
          >
            <CalendarDays className="size-[18px] text-primary" aria-hidden="true" />
            {monthLabel(value)}
          </PopoverTrigger>
          <PopoverContent align="start" className="w-[300px] p-3">
            <MonthGrid
              value={value}
              today={today}
              max={max}
              onPick={(iso) => {
                onChange(iso);
                setOpen(false);
              }}
            />
          </PopoverContent>
        </Popover>
        <div className="flex items-center gap-1">
          {value !== today && (
            <button type="button" onClick={() => onChange(today)} className="h-9 rounded-control px-3 text-sm font-bold text-primary hover:bg-primary-50">
              امروز
            </button>
          )}
          <button type="button" aria-label="هفتهٔ قبل" onClick={() => onChange(shiftDay(value, -7))} className={arrowCls}>
            <ChevronRight className="size-5" aria-hidden="true" />
          </button>
          <button
            type="button"
            aria-label="هفتهٔ بعد"
            disabled={tooLate(nextWeek)}
            onClick={() => onChange(max && shiftDay(value, 7) > max ? max : shiftDay(value, 7))}
            className={arrowCls}
          >
            <ChevronLeft className="size-5" aria-hidden="true" />
          </button>
        </div>
      </div>
      <div role="group" aria-label="روزهای هفته" className="grid grid-cols-7 gap-1">
        {week.map((iso) => {
          const on = iso === value;
          return (
            <button
              key={iso}
              type="button"
              aria-pressed={on}
              aria-label={`${fullLabel(iso)}${iso === today ? ' (امروز)' : ''}`}
              disabled={tooLate(iso)}
              onClick={() => pick(iso)}
              className={cn(
                'relative flex h-16 flex-col items-center justify-center gap-1 rounded-control text-sm transition-colors disabled:opacity-35',
                on ? 'bg-primary text-white' : 'text-ink hover:bg-surface',
              )}
            >
              <span className={cn('text-xs', on ? 'text-white/80' : 'text-ink-2')}>{WEEKDAYS_SHORT[weekdayIndex(iso)]}</span>
              <span className="text-base font-extrabold">{faNum(String(jalaliOf(iso).d))}</span>
              {iso === today && <span className={cn('absolute bottom-1.5 size-1 rounded-full', on ? 'bg-white' : 'bg-primary')} aria-hidden="true" />}
            </button>
          );
        })}
      </div>
    </div>
  );
}

const arrowCls =
  'grid size-9 place-items-center rounded-control text-ink hover:bg-surface disabled:opacity-35 focus-visible:ring-3 focus-visible:ring-primary/30 focus-visible:outline-none';

/** One month of days. With `month` the parent chooses the month and the arrows are hidden. */
export function MonthGrid({ value, today, max, month, onPick }: { value: string; today: string; max?: string; month?: string; onPick: (iso: string) => void }) {
  const [own, setShown] = useState(monthStart(month ?? value));
  const shown = month ?? own;
  const days = monthDays(shown);
  const lead = weekdayIndex(days[0]);
  const prevMonth = monthStart(shiftDay(shown, -1));
  const nextMonth = shiftDay(days[days.length - 1], 1);
  return (
    <div>
      {!month && <div className="mb-2 flex items-center justify-between">
        <button type="button" aria-label="ماه قبل" onClick={() => setShown(prevMonth)} className={arrowCls}>
          <ChevronRight className="size-5" aria-hidden="true" />
        </button>
        <span className="text-sm font-extrabold text-ink" aria-live="polite">
          {monthLabel(shown)}
        </span>
        <button type="button" aria-label="ماه بعد" disabled={!!max && nextMonth > max} onClick={() => setShown(nextMonth)} className={arrowCls}>
          <ChevronLeft className="size-5" aria-hidden="true" />
        </button>
      </div>}
      <div className="grid grid-cols-7 gap-1 text-center" role="grid" aria-label={monthLabel(shown)}>
        {WEEKDAYS_SHORT.map((w) => (
          <span key={w} className="py-1 text-xs text-ink-2" aria-hidden="true">
            {w}
          </span>
        ))}
        {Array.from({ length: lead }, (_, i) => (
          <span key={`l${i}`} />
        ))}
        {days.map((iso) => (
          <button
            key={iso}
            type="button"
            aria-label={fullLabel(iso)}
            aria-pressed={iso === value}
            disabled={!!max && iso > max}
            onClick={() => onPick(iso)}
            className={cn(
              'grid h-9 place-items-center rounded-control text-sm font-bold disabled:opacity-30',
              iso === value ? 'bg-primary text-white' : iso === today ? 'text-primary ring-1 ring-primary/40' : 'text-ink hover:bg-surface',
            )}
          >
            {faNum(String(jalaliOf(iso).d))}
          </button>
        ))}
      </div>
      <button type="button" onClick={() => onPick(today)} className="mt-2 h-9 w-full rounded-control text-sm font-bold text-primary hover:bg-primary-50">
        امروز
      </button>
    </div>
  );
}
