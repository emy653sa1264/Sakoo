import { formatJalali, fromJalali, parseJalali, toJalali } from '@seko/shared';
import { CalendarDays } from 'lucide-react';
import { useState, type ComponentProps } from 'react';
import { Input } from '@/components/ui/input';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { faNum } from '@/lib/format';
import { cn } from '@/lib/utils';
import { MonthGrid } from './JalaliDayPicker';

type InputProps = Pick<ComponentProps<'input'>, 'id' | 'aria-label' | 'aria-invalid' | 'aria-required' | 'aria-describedby' | 'readOnly' | 'className'>;
export interface JalaliDateInputProps extends InputProps {
  /** Gregorian day `YYYY-MM-DD`, or empty. */
  value: string;
  /** The day typed or picked; an unfinished or impossible date gives an empty string. */
  onChange: (iso: string) => void;
  /** Jalali years offered in the calendar, relative to this year. */
  years?: [from: number, to: number];
}

const today = () => new Date(Date.now() + 3.5 * 3_600_000).toISOString().slice(0, 10);
const show = (iso: string) => (iso ? faNum(formatJalali(iso)) : '');
const MONTHS = ['فروردین', 'اردیبهشت', 'خرداد', 'تیر', 'مرداد', 'شهریور', 'مهر', 'آبان', 'آذر', 'دی', 'بهمن', 'اسفند'];
const selectCls = 'h-9 min-w-0 flex-1 rounded-control border border-line bg-white px-2 text-sm font-bold text-ink';

/** Persian date field: type `۱۴۰۵/۱۰/۰۲` (Persian or Latin digits) or pick a day from the calendar. */
export function JalaliDateInput({ value, onChange, years = [-5, 5], className, readOnly, ...input }: JalaliDateInputProps) {
  const [text, setText] = useState(show(value));
  const [sent, setSent] = useState(value);
  const [open, setOpen] = useState(false);
  // The value was changed from outside (loaded, prefilled or cleared): show it.
  if (value !== sent) {
    setSent(value);
    setText(show(value));
  }
  const emit = (iso: string) => {
    setSent(iso);
    onChange(iso);
  };
  return (
    <div className={cn('relative', className)}>
      <Input
        {...input}
        dir="ltr"
        inputMode="numeric"
        autoComplete="off"
        placeholder="۱۴۰۵/۰۱/۳۱"
        maxLength={10}
        readOnly={readOnly}
        className={cn('ps-11 text-end', readOnly && 'bg-surface text-ink-2')}
        value={text}
        onChange={(e) => {
          setText(faNum(e.target.value));
          emit(parseJalali(e.target.value) ?? '');
        }}
        onBlur={() => value && setText(show(value))}
      />
      {!readOnly && (
        <Popover open={open} onOpenChange={setOpen}>
          <PopoverTrigger
            type="button"
            aria-label={input['aria-label'] ? `تقویم ${input['aria-label']}` : 'باز کردن تقویم'}
            className="absolute inset-y-0 left-0 grid w-11 place-items-center rounded-control text-primary focus-visible:ring-3 focus-visible:ring-primary/30 focus-visible:outline-none"
          >
            <CalendarDays className="size-[18px]" aria-hidden="true" />
          </PopoverTrigger>
          <PopoverContent align="end" className="w-[300px] p-3">
            <Calendar
              value={value}
              years={years}
              onPick={(iso) => {
                emit(iso);
                setText(show(iso));
                setOpen(false);
              }}
            />
          </PopoverContent>
        </Popover>
      )}
    </div>
  );
}

function Calendar({ value, years, onPick }: { value: string; years: [number, number]; onPick: (iso: string) => void }) {
  const now = today();
  const thisYear = toJalali(now).y;
  const [first, setFirst] = useState(() => {
    const { y, m } = toJalali(value || now);
    return { y: Math.min(Math.max(y, thisYear + years[0]), thisYear + years[1]), m };
  });
  const list = Array.from({ length: years[1] - years[0] + 1 }, (_, i) => thisYear + years[1] - i);
  const shown = fromJalali({ ...first, d: 1 })!;
  return (
    <div>
      <div className="mb-2 flex gap-2">
        <select aria-label="ماه" className={selectCls} value={first.m} onChange={(e) => setFirst({ ...first, m: Number(e.target.value) })}>
          {MONTHS.map((name, i) => <option key={name} value={i + 1}>{name}</option>)}
        </select>
        <select aria-label="سال" className={selectCls} value={first.y} onChange={(e) => setFirst({ ...first, y: Number(e.target.value) })}>
          {list.map((y) => <option key={y} value={y}>{faNum(String(y))}</option>)}
        </select>
      </div>
      <MonthGrid value={value} month={shown} today={now} onPick={onPick} />
    </div>
  );
}

/** Day and time as `YYYY-MM-DDTHH:mm` (the value of a `datetime-local` field). */
export function JalaliDateTimeInput({ value, onChange, defaultTime = '00:00', id, className, ...rest }: Omit<JalaliDateInputProps, 'years'> & { defaultTime?: string }) {
  const [day = '', time = ''] = value.split('T');
  // A time typed before the day waits here.
  const [clock, setClock] = useState(time || defaultTime);
  const at = time || clock;
  return (
    <div className={cn('flex gap-2', className)}>
      <JalaliDateInput {...rest} id={id} className="min-w-0 flex-1" value={day} onChange={(d) => onChange(d ? `${d}T${at}` : '')} />
      <input
        type="time"
        aria-label="ساعت"
        dir="ltr"
        className="h-12 w-28 shrink-0 rounded-control border border-line bg-white px-2 text-sm text-ink"
        value={at}
        onChange={(e) => {
          if (!e.target.value) return;
          setClock(e.target.value);
          if (day) onChange(`${day}T${e.target.value}`);
        }}
      />
    </div>
  );
}
