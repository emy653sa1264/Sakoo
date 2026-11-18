import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Skeleton } from '@/components/ui/skeleton';
import { analyticsKeys, fetchFinancial, type AnalyticsFilters } from '@/features/analytics/api';
import { faInt, faMoney } from '@/lib/format';
import { MonthBars } from '../reports/charts';
import { EmptyNote, FilterBar, Kpi, Panel } from './AnalyticsParts';

const millions = (n: number) => faInt(Math.round(n / 1000) / 1000);

/** Admin «تحلیل مالی» (design 05): KPIs, revenue series, top spaces and owners, Excel / PDF export. */
export default function FinancialAnalyticsPage() {
  const [filters, setFilters] = useState<AnalyticsFilters>({});
  const q = useQuery({ queryKey: analyticsKeys.financial(filters), queryFn: () => fetchFinancial(filters), placeholderData: (p) => p });
  const d = q.data;
  const k = d?.kpis;

  return (
    <div className="space-y-5">
      <h1 className="text-[26px] font-extrabold text-ink">تحلیل مالی</h1>
      <FilterBar kind="financial" value={filters} onChange={setFilters} />
      {q.isLoading ? (
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4" aria-busy="true">{Array.from({ length: 8 }, (_, i) => <Skeleton key={i} className="h-24 rounded-card" />)}</div>
      ) : q.isError || !d || !k ? (
        <p className="text-sm text-danger">{q.error?.message ?? 'دریافت گزارش ممکن نشد.'}</p>
      ) : (
        <>
          <p className="text-[13px] text-ink-2">بازه: <bdi dir="ltr">{d.range.from}</bdi> تا <bdi dir="ltr">{d.range.to}</bdi></p>
          <section aria-label="شاخص‌های مالی" className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Kpi label="درآمد ناخالص" value={faMoney(k.grossRevenue)} />
            <Kpi label="بازپرداخت‌ها" value={faMoney(k.refunds)} tone="text-danger" />
            <Kpi label="کارمزد سکو" value={faMoney(k.platformCommission)} tone="text-primary" />
            <Kpi label="درآمد خالص سکو" value={faMoney(k.netPlatformRevenue)} tone="text-primary" />
            <Kpi label="سهم ارائه‌دهندگان (واریزشده)" value={faMoney(k.ownerPayoutsSettled)} tone="text-success" />
            <Kpi label="سهم ارائه‌دهندگان (در انتظار)" value={faMoney(k.ownerPayoutsPending)} />
            <Kpi label="هزینه تخفیف‌ها" value={faMoney(k.discountCost)} />
            <Kpi label="رزروهای پرداخت‌شده" value={faInt(k.bookings)} />
          </section>
          <p className="text-[12px] text-ink-2">تخفیف باشگاه {faMoney(k.clubDiscount)} · تخفیف کوپن {faMoney(k.couponDiscount)}؛ درآمد خالص سکو = کارمزد منهای تخفیف کوپن.</p>
          {k.bookings === 0 ? (
            <Panel title="روند درآمد"><EmptyNote /></Panel>
          ) : (
            <>
              <Panel title={d.range.granularity === 'month' ? 'درآمد ماهانه' : 'درآمد روزانه'}>
                <MonthBars data={d.series.map((p) => ({ key: p.key, label: p.label, value: p.gross }))} format={millions} />
                <p className="mt-2 text-[12px] text-ink-2">میلیون تومان</p>
              </Panel>
              <div className="grid gap-5 lg:grid-cols-2">
                <Panel title="برترین فضاها">
                  <table className="w-full text-start text-[14px]">
                    <thead className="text-[13px] text-ink-2"><tr><th className="py-2 text-start">فضا</th><th className="text-start">رزرو</th><th className="text-start">ناخالص</th><th className="text-start">کارمزد</th></tr></thead>
                    <tbody>{d.topSpaces.map((s) => <tr key={s.spaceId} className="border-t border-line"><td className="py-2 font-bold text-ink">{s.name}<span className="block text-[12px] font-normal text-ink-2">{s.ownerName}</span></td><td>{faInt(s.bookings)}</td><td>{faMoney(s.gross)}</td><td>{faMoney(s.commission)}</td></tr>)}</tbody>
                  </table>
                </Panel>
                <Panel title="برترین مالکان">
                  <table className="w-full text-start text-[14px]">
                    <thead className="text-[13px] text-ink-2"><tr><th className="py-2 text-start">مالک</th><th className="text-start">رزرو</th><th className="text-start">ناخالص</th><th className="text-start">سهم مالک</th></tr></thead>
                    <tbody>{d.topOwners.map((o) => <tr key={o.ownerId} className="border-t border-line"><td className="py-2 font-bold text-ink">{o.name}</td><td>{faInt(o.bookings)}</td><td>{faMoney(o.gross)}</td><td>{faMoney(o.ownerAmount)}</td></tr>)}</tbody>
                  </table>
                </Panel>
              </div>
            </>
          )}
        </>
      )}
    </div>
  );
}
