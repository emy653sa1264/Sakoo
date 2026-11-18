import type { SpaceDto } from '@seko/shared';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { useNavigate } from 'react-router';
import { JalaliDayPicker } from '@/components/common/JalaliDayPicker';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { bookingKeys, fetchAvailability, MAX_UNITS, shiftIso, tehranToday } from '@/features/bookings/api';
import { faInt, faMoney, faNum } from '@/lib/format';
import { cn } from '@/lib/utils';

/** Contiguous free hours from `idx` (1–4) — the longest booking that can start at that slot. */
function runFrom(slots: { state: string }[], idx: number) {
  let n = 0;
  while (idx + n < slots.length && n < MAX_UNITS && slots[idx + n]!.state === 'free') n++;
  return n;
}

/** Design 02 «جزئیات و انتخاب ساعت»: day strip, free-hour grid, duration, total and «ادامه و پرداخت». */
export function BookingPanel({ space }: { space: Pick<SpaceDto, 'id' | 'pricingType' | 'basePrice'> }) {
  const navigate = useNavigate();
  const today = tehranToday();
  const [date, setDate] = useState(today);
  const [picked, setPicked] = useState<{ date: string; idx: number }>();
  const [units, setUnits] = useState(1);
  const q = useQuery({ queryKey: bookingKeys.availability(space.id, date), queryFn: () => fetchAvailability(space.id, date) });
  const slots = q.data?.[0]?.slots ?? [];
  const hourly = space.pricingType === 'hourly';
  const idx = picked?.date === date ? picked.idx : undefined;
  const chosen = idx === undefined ? undefined : slots[idx];
  const maxUnits = idx === undefined || !hourly ? 1 : runFrom(slots, idx);
  const n = Math.min(units, Math.max(maxUnits, 1));
  const covered = chosen ? slots.slice(idx, idx! + n) : [];
  // An offer covers exactly one slot, so it only prices a single-hour pick.
  const total = n === 1 && chosen?.offer ? chosen.offer.finalPrice : covered.reduce((s, x) => s + x.price, 0);

  const pick = (i: number) => {
    setPicked({ date, idx: i });
    setUnits(1);
  };
  const go = () => {
    if (!chosen) return;
    const p = new URLSearchParams({ date, start: chosen.start, units: String(n) });
    navigate(`/spaces/${encodeURIComponent(space.id)}/book?${p.toString()}`);
  };

  return (
    <section className="mt-6 rounded-card bg-primary-50 p-4" aria-label="رزرو">
      <h2 className="text-sm font-extrabold text-ink">تاریخ</h2>
      <div className="mt-2">
        <JalaliDayPicker value={date} today={today} max={shiftIso(today, 60)} onChange={setDate} />
      </div>

      <h2 className="mt-4 text-sm font-extrabold text-ink">{hourly ? 'ساعت‌های آزاد' : 'جلسه‌های آزاد'}</h2>
      {q.isLoading ? (
        <Skeleton className="mt-2 h-24 rounded-card" />
      ) : q.isError ? (
        <p className="mt-2 text-sm text-danger">{(q.error as Error).message}</p>
      ) : slots.length === 0 ? (
        <p className="mt-2 rounded-control bg-white p-3 text-sm text-ink-2">در این روز ساعتی برای رزرو تعریف نشده است.</p>
      ) : (
        <ul className="mt-2 grid grid-cols-3 gap-2">
          {slots.map((s, i) => {
            const on = idx !== undefined && i >= idx && i < idx + n;
            const free = s.state === 'free';
            return (
              <li key={s.start}>
                <button
                  type="button"
                  disabled={!free}
                  aria-pressed={on}
                  aria-label={`ساعت ${faNum(s.start)} تا ${faNum(s.end)}${free ? (s.offer ? ` — ${faNum(s.offer.percent)}٪ تخفیف` : '') : s.state === 'booked' ? ' — رزرو شده' : ' — گذشته'}`}
                  onClick={() => pick(i)}
                  className={cn(
                    'flex h-14 w-full flex-col items-center justify-center rounded-control border text-[15px] font-extrabold transition-colors focus-visible:ring-3 focus-visible:ring-primary/30 focus-visible:outline-none',
                    on ? 'border-primary bg-primary text-white' : free && s.offer ? 'border-warning/60 bg-warning-50 text-ink hover:border-primary' : free ? 'border-line bg-white text-ink hover:border-primary' : 'border-line/60 bg-surface text-ink-2/60 line-through',
                  )}
                >
                  {hourly ? faNum(s.start) : `${faNum(s.start)} – ${faNum(s.end)}`}
                  {free && s.offer && (
                    <span className="flex items-center gap-1 text-[11px] font-bold">
                      <s className="opacity-70">{faInt(s.price)}</s>
                      <span className={on ? 'text-white' : 'text-danger'}>{faNum(s.offer.percent)}٪</span>
                    </span>
                  )}
                </button>
              </li>
            );
          })}
        </ul>
      )}
      <p className="mt-2 text-[12px] text-ink-2">خاکستری = رزرو شده یا گذشته</p>

      {hourly && chosen && maxUnits > 1 && (
        <div className="mt-3">
          <h3 className="text-sm font-extrabold text-ink">مدت</h3>
          <div role="radiogroup" aria-label="مدت" className="mt-2 flex flex-wrap gap-2">
            {Array.from({ length: maxUnits }, (_, k) => k + 1).map((u) => (
              <button
                key={u}
                type="button"
                role="radio"
                aria-checked={n === u}
                onClick={() => setUnits(u)}
                className={cn('h-9 rounded-pill border px-4 text-sm font-bold', n === u ? 'border-primary bg-primary text-white' : 'border-line bg-white text-ink')}
              >
                {faNum(u)} ساعت
              </button>
            ))}
          </div>
        </div>
      )}

      <div className="mt-4 flex items-center justify-between gap-3 rounded-control bg-white p-3 text-sm">
        <span className="text-ink-2">
          {chosen ? `${faNum(chosen.start)} – ${faNum(covered[covered.length - 1]!.end)}${hourly ? ` · ${faNum(n)} ساعت` : ''}` : 'ساعتی انتخاب نشده است'}
        </span>
        <span data-testid="total" className="text-[18px] font-extrabold text-primary">{chosen ? faMoney(total) : faMoney(0)}</span>
      </div>
      <Button type="button" size="lg" className="mt-3 w-full" disabled={!chosen} onClick={go}>
        ادامه و پرداخت
      </Button>
    </section>
  );
}
