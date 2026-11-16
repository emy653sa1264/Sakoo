import { useQuery } from '@tanstack/react-query';
import { Download, RotateCw } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { useSearchParams } from 'react-router';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { downloadText, reportCsv } from '@/features/admin/csv';
import { fetchReport, platformKeys, type PlatformReport, type ReportPoint } from '@/features/admin/platform-api';
import { faDate, faInt, faNum } from '@/lib/format';
import { cn } from '@/lib/utils';
import { MonthBars, RoleStatusBars } from './charts';

const PERIODS = [3, 6, 12, 24] as const;
type Period = (typeof PERIODS)[number];

/** Toman → «۴۸٫۶» (millions, one decimal). */
const millions = (toman: number) => faNum(Math.round((toman / 1_000_000) * 10) / 10);

type MetricKey = Exclude<keyof ReportPoint, 'key' | 'year' | 'month' | 'label'>;
const METRICS: { key: MetricKey; label: string; money?: boolean }[] = [
  { key: 'registrations', label: 'ثبت‌نام' },
  { key: 'newUsers', label: 'کاربر جدید' },
  { key: 'tuition', label: 'شهریه', money: true },
  { key: 'shop', label: 'فروشگاه', money: true },
  { key: 'topups', label: 'شارژ کیف پول', money: true },
  { key: 'withdrawalsPaid', label: 'برداشت', money: true },
  { key: 'memberships', label: 'عضویت کلوب' },
  { key: 'certificates', label: 'گواهی' },
];

function Kpi({ label, value, unit, note }: { label: string; value: string; unit: string; note: string }) {
  return (
    <div className="rounded-card border border-line/70 bg-white px-5 py-4 shadow-card">
      <div className="text-[13px] font-medium text-ink-2">{label}</div>
      <div className="mt-2 flex items-baseline gap-2">
        <span className="text-[26px] leading-none font-black text-ink sm:text-[30px]">{value}</span>
        <span className="text-[13px] font-medium text-ink-2">{unit}</span>
      </div>
      <div className="mt-3 text-[12px] font-medium text-ink-2">{note}</div>
    </div>
  );
}

function Panel({ title, subtitle, action, children, className }: { title: string; subtitle?: string; action?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section aria-label={title} className={cn('min-w-0 rounded-card border border-line/70 bg-white p-5 shadow-card sm:p-6', className)}>
      <div className="mb-5 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-base font-extrabold text-ink">{title}</h2>
          {subtitle && <p className="mt-1 text-caption text-ink-2">{subtitle}</p>}
        </div>
        {action}
      </div>
      {children}
    </section>
  );
}

function Kpis({ r }: { r: PlatformReport }) {
  const t = r.totals;
  const by = t.registrations.byStatus;
  return (
    <section aria-label="شاخص‌های کلیدی" className="grid grid-cols-2 gap-3 lg:grid-cols-4 lg:gap-4">
      <Kpi label="ثبت‌نام‌ها" value={faInt(t.registrations.total)} unit="درخواست" note={`${faInt(by.approved ?? 0)} تأییدشده · ${faInt(by.pending ?? 0)} در انتظار`} />
      <Kpi label="کاربران فعال" value={faInt(t.activeUsers)} unit="کاربر" note={`${faInt(t.newUsers)} عضو جدید`} />
      <Kpi label="شهریهٔ پرداخت‌شده" value={millions(t.tuition.amount)} unit="میلیون تومان" note={`${faInt(t.tuition.count)} پرداخت`} />
      <Kpi label="فروش فروشگاه" value={millions(t.shop.amount)} unit="میلیون تومان" note={`${faInt(t.shop.count)} سفارش پرداخت‌شده`} />
      <Kpi label="شارژ کیف پول" value={millions(t.topups.amount)} unit="میلیون تومان" note={`${faInt(t.topups.count)} شارژ`} />
      <Kpi
        label="برداشت‌های واریزشده"
        value={millions(t.withdrawalsPaid.amount)}
        unit="میلیون تومان"
        note={`${faInt(t.withdrawalsRequested.count)} درخواست · ${faInt(t.withdrawalsPaid.count)} واریز`}
      />
      <Kpi label="عضویت کلوب ۱۸۰" value={faInt(t.memberships)} unit="عضویت جدید" note="ثبت‌نام در کلوب‌های حرفه‌ای" />
      <Kpi label="گواهی‌های صادرشده" value={faInt(t.certificates)} unit="گواهی" note="گواهی رسمی کلوب ۱۸۰" />
    </section>
  );
}

/** /admin/reports — platform statistics over the last N Jalali months, with CSV export. */
export default function ReportsPage() {
  const [params, setParams] = useSearchParams();
  const raw = Number(params.get('months'));
  const months: Period = (PERIODS as readonly number[]).includes(raw) ? (raw as Period) : 6;
  const [metric, setMetric] = useState<MetricKey>('registrations');
  const q = useQuery({ queryKey: platformKeys.reports(months), queryFn: () => fetchReport(months), placeholderData: (p) => p });
  const r = q.data;
  const m = METRICS.find((x) => x.key === metric)!;

  const setMonths = (n: Period) => {
    const next = new URLSearchParams(params);
    if (n === 6) next.delete('months');
    else next.set('months', String(n));
    setParams(next, { replace: true });
  };

  return (
    <div className="space-y-5 lg:space-y-6">
      <header className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
        <div>
          <h1 className="text-[26px] leading-tight font-extrabold text-ink sm:text-h1">گزارش‌ها</h1>
          <p className="mt-1 text-sm text-ink-2">{r ? `از ${faDate(r.from)} تا ${faDate(r.to)}` : 'آمار پلتفرم به تفکیک ماه'}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div role="radiogroup" aria-label="بازهٔ گزارش" className="flex rounded-control border border-line bg-white p-1">
            {PERIODS.map((n) => (
              <button
                key={n}
                type="button"
                role="radio"
                aria-checked={months === n}
                onClick={() => setMonths(n)}
                className={cn(
                  'h-9 rounded-[10px] px-3 text-[13px] font-bold whitespace-nowrap transition-colors',
                  months === n ? 'bg-primary text-white' : 'text-ink-2 hover:text-ink',
                )}
              >
                {faNum(n)} ماه
              </button>
            ))}
          </div>
          <Button variant="outline" className="h-11" disabled={!r} onClick={() => r && downloadText(`seko-report-${months}m.csv`, reportCsv(r))}>
            <Download aria-hidden="true" />
            خروجی اکسل
          </Button>
        </div>
      </header>

      {q.isLoading ? (
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4 lg:gap-4" aria-busy="true">
          {Array.from({ length: 8 }, (_, i) => (
            <Skeleton key={i} className="h-[118px] rounded-card" />
          ))}
        </div>
      ) : q.isError || !r ? (
        <div className="rounded-card border border-line/70 bg-white px-5 py-10 text-center">
          <p className="text-sm text-danger">{q.error?.message ?? 'دریافت گزارش ممکن نشد.'}</p>
          <Button variant="outline" size="sm" className="mt-3" onClick={() => q.refetch()}>
            <RotateCw aria-hidden="true" />
            تلاش دوباره
          </Button>
        </div>
      ) : (
        <>
          <Kpis r={r} />
          <div className="grid gap-5 xl:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
            <Panel
              title="روند ماهانه"
              subtitle={m.money ? 'میلیون تومان در هر ماه' : 'تعداد در هر ماه'}
              action={
                <select
                  aria-label="شاخص نمودار"
                  value={metric}
                  onChange={(e) => setMetric(e.target.value as MetricKey)}
                  className="h-10 max-w-full rounded-pill border border-line bg-white px-3 text-[13px] font-semibold text-ink"
                >
                  {METRICS.map((x) => (
                    <option key={x.key} value={x.key}>
                      {x.label}
                    </option>
                  ))}
                </select>
              }
            >
              <MonthBars
                data={r.series.map((p) => ({ key: p.key, label: p.label, value: p[metric] }))}
                format={m.money ? millions : faInt}
              />
            </Panel>
            <Panel title="ثبت‌نام بر اساس نقش" subtitle={`${faInt(r.totals.registrations.total)} درخواست در این بازه`}>
              <RoleStatusBars byRoleStatus={r.totals.registrations.byRoleStatus} />
            </Panel>
          </div>
        </>
      )}
    </div>
  );
}
