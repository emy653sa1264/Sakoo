import { faNum, faPercent } from '@/lib/format';
import { cn } from '@/lib/utils';

/**
 * «نرخ حضور هفتگی» — 8 vertical bars (board 04). Oldest week sits at the right (RTL reading order);
 * the current week is solid primary with its value on top, the rest are light.
 */
export function WeeklyBars({ data, className }: { data: { week: number; rate: number | null }[]; className?: string }) {
  const last = data.length - 1;
  return (
    <div className={cn('flex gap-3', className)}>
      <ul className="flex h-[190px] flex-col justify-between text-[11px] text-ink-2/80" aria-hidden="true">
        <li className="-mt-2">{faPercent(100)}</li>
        <li>{faPercent(50)}</li>
        <li className="-mb-2">{faPercent(0)}</li>
      </ul>
      <div className="flex-1">
        <div className="relative h-[190px] border-b border-line">
          <div className="pointer-events-none absolute inset-x-0 top-1/2 border-t border-dashed border-line" aria-hidden="true" />
          <ul className="relative flex h-full items-end justify-between gap-2 sm:gap-3">
            {data.map((d, i) => (
              <li
                key={d.week}
                className="flex h-full flex-1 flex-col items-center justify-end"
                aria-label={`هفتهٔ ${faNum(d.week)}: ${d.rate === null ? 'بدون ثبت' : faPercent(d.rate)}`}
              >
                <span
                  className={cn('relative block w-full max-w-[30px] rounded-t-[6px]', i === last ? 'bg-primary' : 'bg-[#AAB1F4]')}
                  style={{ height: `${d.rate === null ? 0 : Math.max(d.rate, 2)}%` }}
                >
                  {i === last && d.rate !== null && (
                    <span className="absolute -top-5 left-1/2 -translate-x-1/2 text-[12px] font-extrabold whitespace-nowrap text-ink">
                      {faPercent(d.rate)}
                    </span>
                  )}
                </span>
              </li>
            ))}
          </ul>
        </div>
        <ul className="mt-2 flex justify-between gap-2 sm:gap-3" aria-hidden="true">
          {data.map((d) => (
            <li key={d.week} className="flex-1 text-center text-[11px] text-ink-2">
              {faNum(d.week)}
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

/** «روند درآمد ماهانه» — area line chart in millions of Toman (board 04). Oldest month on the right. */
export function RevenueLine({
  data,
  className,
}: {
  data: { year: number; monthName: string; toman: number }[];
  className?: string;
}) {
  const W = 640;
  const H = 220;
  const padL = 12;
  const padR = 12;
  const padT = 14;
  const padB = 10;
  const values = data.map((d) => d.toman / 1_000_000);
  const hi = Math.max(10, Math.ceil(Math.max(...values, 0) / 10) * 10);
  const lo = Math.max(0, Math.floor(Math.min(...values, hi) / 10) * 10 - 10);
  const ticks = Array.from({ length: 5 }, (_, i) => lo + ((hi - lo) / 4) * i);
  const n = data.length;
  const x = (i: number) => (n <= 1 ? W / 2 : W - padR - (i * (W - padL - padR)) / (n - 1));
  const y = (v: number) => padT + (1 - (v - lo) / (hi - lo || 1)) * (H - padT - padB);
  const pts = values.map((v, i) => `${x(i).toFixed(1)},${y(v).toFixed(1)}`);
  const line = `M ${pts.join(' L ')}`;
  const area = `${line} L ${x(n - 1).toFixed(1)},${H - padB} L ${x(0).toFixed(1)},${H - padB} Z`;
  const lastV = values[n - 1] ?? 0;
  const lastX = x(n - 1);
  const lastY = y(lastV);
  const lastD = data[n - 1];
  const tipLeftPct = (lastX / W) * 100;

  return (
    <div className={cn('flex gap-3', className)}>
      <ul className="flex h-[200px] flex-col-reverse justify-between pb-1 text-[11px] text-ink-2/80 sm:h-[230px]" aria-hidden="true">
        {ticks.map((t) => (
          <li key={t}>{faNum(Math.round(t))}</li>
        ))}
      </ul>
      <div className="relative min-w-0 flex-1">
        <svg viewBox={`0 0 ${W} ${H}`} className="block h-[200px] w-full sm:h-[230px]" preserveAspectRatio="none" aria-hidden="true">
          <defs>
            <linearGradient id="rev-fill" x1="0" x2="0" y1="0" y2="1">
              <stop offset="0" stopColor="#3A47E8" stopOpacity="0.16" />
              <stop offset="1" stopColor="#3A47E8" stopOpacity="0" />
            </linearGradient>
          </defs>
          {ticks.map((t) => (
            <line key={t} x1={0} x2={W} y1={y(t)} y2={y(t)} stroke="#E3E6EF" strokeWidth="1" vectorEffect="non-scaling-stroke" />
          ))}
          {n > 0 && (
            <>
              <line x1={lastX} x2={lastX} y1={lastY} y2={H - padB} stroke="#C9CEE0" strokeDasharray="4 4" vectorEffect="non-scaling-stroke" />
              <path d={area} fill="url(#rev-fill)" />
              <path d={line} fill="none" stroke="#3A47E8" strokeWidth="2.5" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
            </>
          )}
        </svg>
        {n > 0 && (
          <>
            <span
              className="pointer-events-none absolute size-3 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white bg-primary"
              style={{ left: `${tipLeftPct}%`, top: `${(lastY / H) * 100}%` }}
              aria-hidden="true"
            />
            <div
              className="absolute rounded-control bg-navy px-3 py-2 text-white shadow-lg"
              style={{ left: `calc(${tipLeftPct}% + 12px)`, top: '34%' }}
            >
              <div className="text-[11px] text-white/70">
                {lastD.monthName} {faNum(lastD.year)}
              </div>
              <div className="text-[13px] font-extrabold whitespace-nowrap">{faNum(Math.round(lastV * 10) / 10)} میلیون تومان</div>
            </div>
          </>
        )}
        <ul className="mt-2 flex justify-between text-[12px] text-ink-2" aria-hidden="true">
          {data.map((d) => (
            <li key={`${d.year}-${d.monthName}`}>{d.monthName}</li>
          ))}
        </ul>
      </div>
    </div>
  );
}
