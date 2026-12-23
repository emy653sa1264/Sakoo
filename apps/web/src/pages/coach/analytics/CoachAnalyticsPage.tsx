import { CoachIncomeSourceLabels, CoachIncomeSources, type CoachAnalyticsDto, type CoachIncomeSource } from '@seko/shared';
import { useQuery } from '@tanstack/react-query';
import { GraduationCap, UserPlus, Users, Wallet } from 'lucide-react';
import { useState } from 'react';
import { StatCard } from '@/components/common/StatCard';
import { LoadError, Loading, Panel } from '@/features/coach/ui';
import { courseKeys, fetchCoachAnalytics } from '@/features/courses/api';
import { faDate, faMoney, faNum } from '@/lib/format';
import { cn } from '@/lib/utils';

/** Fixed hue per source (CVD-validated order); text stays in ink, and every value is also in a label or table. */
const COLOR: Record<CoachIncomeSource, string> = { parents: '#e87ba4', tuition: '#2a78d6', courses: '#1baf7a', clubs: '#eda100', store: '#008300', spaces: '#4a3aa7', other: '#e34948' };
const RANGES = [1, 3, 6, 12] as const;

const Dot = ({ s }: { s: CoachIncomeSource }) => <span aria-hidden="true" className="inline-block size-3 shrink-0 rounded-[3px]" style={{ background: COLOR[s] }} />;

function MonthlyChart({ months }: { months: CoachAnalyticsDto['months'] }) {
  const [active, setActive] = useState(months.length - 1);
  const max = Math.max(1, ...months.map((m) => m.total));
  const m = months[Math.min(active, months.length - 1)]!;
  return (
    <div>
      <div className="flex h-56 items-end gap-2 border-b border-line">
        {months.map((x, i) => (
          <button
            key={i}
            type="button"
            aria-label={`${x.label}: ${faMoney(x.total)}`}
            onMouseEnter={() => setActive(i)}
            onFocus={() => setActive(i)}
            className={cn('flex h-full min-w-0 flex-1 items-end justify-center rounded-t-control', i === active && 'bg-surface')}
          >
            <span className="flex w-full max-w-10 flex-col-reverse gap-[2px] overflow-hidden rounded-t-[4px]" style={{ height: `${(x.total / max) * 100}%` }}>
              {CoachIncomeSources.filter((s) => x.bySource[s] > 0).map((s) => (
                <span key={s} className="block min-h-[2px] w-full" style={{ flexGrow: x.bySource[s], flexBasis: 0, background: COLOR[s] }} />
              ))}
            </span>
          </button>
        ))}
      </div>
      <div className="mt-1 flex gap-2 text-center text-caption font-normal text-ink-2">
        {months.map((x, i) => <span key={i} className="min-w-0 flex-1 truncate">{x.label}</span>)}
      </div>
      <p className="mt-3 text-sm text-ink" aria-live="polite">
        <b>{m.label}: {faMoney(m.total)}</b>
        {CoachIncomeSources.filter((s) => m.bySource[s] > 0).map((s) => (
          <span key={s} className="ms-3 inline-flex items-center gap-1.5 text-ink-2"><Dot s={s} />{CoachIncomeSourceLabels[s]} {faMoney(m.bySource[s])}</span>
        ))}
      </p>
    </div>
  );
}

function SourceBars({ d }: { d: CoachAnalyticsDto }) {
  const max = Math.max(1, ...Object.values(d.bySource));
  return (
    <ul className="space-y-3">
      {CoachIncomeSources.map((s) => (
        <li key={s} className="text-sm">
          <div className="flex items-center gap-2">
            <Dot s={s} />
            <span className="text-ink">{CoachIncomeSourceLabels[s]}</span>
            <span className="ms-auto font-bold text-ink">{faMoney(d.bySource[s])}</span>
            <span className="w-12 text-end text-ink-2">{faNum(d.total ? Math.round((d.bySource[s] / d.total) * 100) : 0)}٪</span>
          </div>
          <div className="mt-1 h-2 rounded-full bg-surface">
            <div className="h-2 rounded-full" style={{ width: `${(d.bySource[s] / max) * 100}%`, background: COLOR[s] }} />
          </div>
        </li>
      ))}
    </ul>
  );
}

/** Coach BI dashboard: every income source, by month, with the coach / platform split per transaction. */
export default function CoachAnalyticsPage() {
  const [range, setRange] = useState<(typeof RANGES)[number]>(6);
  const q = useQuery({ queryKey: courseKeys.analytics(range), queryFn: () => fetchCoachAnalytics(range) });
  const d = q.data;
  const money = (v: number | null) => (v === null ? '—' : faMoney(v));
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-[26px] font-extrabold text-ink">داشبورد درآمد</h1>
        <div role="group" aria-label="بازهٔ زمانی" className="flex flex-wrap rounded-control bg-white p-1 shadow-card">
          {RANGES.map((r) => (
            <button key={r} type="button" aria-pressed={r === range} onClick={() => setRange(r)} className={cn('rounded-control px-4 py-2 text-sm font-bold', r === range ? 'bg-primary text-white' : 'text-ink-2')}>
              {r === 1 ? 'این ماه' : `${faNum(r)} ماه`}
            </button>
          ))}
        </div>
      </div>
      {q.isLoading ? <Loading /> : !d ? <LoadError error={q.error} /> : (
        <>
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <StatCard icon={Wallet} label="درآمد کل" value={d.total} unit="تومان" />
            <StatCard icon={Users} label="شاگردان فعال" value={d.activeStudents} tone="success" />
            <StatCard icon={UserPlus} label="شاگردان جدید در بازه" value={d.newStudents} tone="saffron" />
            <StatCard icon={GraduationCap} label="خریداران دوره" value={d.courseBuyers} tone="navy" />
          </div>
          <div className="grid gap-4 *:min-w-0 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
            <Panel title="درآمد ماهانه به تفکیک منبع"><MonthlyChart months={d.months} /></Panel>
            <Panel title="سهم هر منبع"><SourceBars d={d} /></Panel>
          </div>
          <Panel title="جدول ماهانه">
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead><tr className="text-ink-2"><th className="py-2 text-start">ماه</th>{CoachIncomeSources.map((s) => <th key={s} className="px-2 text-start">{CoachIncomeSourceLabels[s]}</th>)}<th className="text-start">جمع</th></tr></thead>
                <tbody>
                  {d.months.map((m, i) => (
                    <tr key={i} className="border-t border-line text-ink"><td className="py-2">{m.label}</td>{CoachIncomeSources.map((s) => <td key={s} className="px-2">{faNum(m.bySource[s].toLocaleString('en-US'))}</td>)}<td className="font-bold">{faMoney(m.total)}</td></tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Panel>
          <Panel title="تراکنش‌ها و تقسیم درآمد" subtitle="۵۰ مورد آخر">
            {!d.transactions.length ? <p className="text-sm text-ink-2">در این بازه درآمدی ثبت نشده است.</p> : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead><tr className="text-ink-2">{['تاریخ', 'شرح', 'منبع', 'مبلغ کل', 'سهم مربی', 'سهم سکو'].map((h) => <th key={h} className="px-2 py-2 text-start">{h}</th>)}</tr></thead>
                  <tbody>
                    {d.transactions.map((t) => (
                      <tr key={t.id} className="border-t border-line text-ink">
                        <td className="whitespace-nowrap px-2 py-2">{faDate(t.at, 'short')}</td>
                        <td className="px-2">{t.description}</td>
                        <td className="whitespace-nowrap px-2"><span className="inline-flex items-center gap-1.5"><Dot s={t.source} />{CoachIncomeSourceLabels[t.source]}</span></td>
                        <td className="whitespace-nowrap px-2">{money(t.gross)}</td>
                        <td className="whitespace-nowrap px-2 font-bold">{money(t.coach)}</td>
                        <td className="whitespace-nowrap px-2">{money(t.platform)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Panel>
        </>
      )}
    </div>
  );
}
