import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Skeleton } from '@/components/ui/skeleton';
import { analyticsKeys, fetchMarketing, type AnalyticsFilters } from '@/features/analytics/api';
import { faInt, faMoney, faPercent } from '@/lib/format';
import { EmptyNote, FilterBar, HBars, Kpi, Panel } from './AnalyticsParts';

/** Admin «تحلیل بازاریابی»: coupons, offers, conversion, new vs repeat customers and booking breakdowns. */
export default function MarketingAnalyticsPage() {
  const [filters, setFilters] = useState<AnalyticsFilters>({});
  const q = useQuery({ queryKey: analyticsKeys.marketing(filters), queryFn: () => fetchMarketing(filters), placeholderData: (p) => p });
  const d = q.data;

  return (
    <div className="space-y-5">
      <h1 className="text-[26px] font-extrabold text-ink">تحلیل بازاریابی</h1>
      <FilterBar kind="marketing" value={filters} onChange={setFilters} />
      {q.isLoading ? (
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4" aria-busy="true">{Array.from({ length: 8 }, (_, i) => <Skeleton key={i} className="h-24 rounded-card" />)}</div>
      ) : q.isError || !d ? (
        <p className="text-sm text-danger">{q.error?.message ?? 'دریافت گزارش ممکن نشد.'}</p>
      ) : (
        <>
          <section aria-label="شاخص‌های بازاریابی" className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Kpi label="تعداد مصرف کوپن" value={faInt(d.coupons.redemptions)} />
            <Kpi label="تخفیف کوپن" value={faMoney(d.coupons.discount || d.coupons.bookingsCouponDiscount)} />
            <Kpi label="نرخ تبدیل رزرو" value={faPercent(d.conversion.rate * 100)} tone="text-primary" />
            <Kpi label="پیشنهادهای رزروشده" value={`${faInt(d.offers.booked)} از ${faInt(d.offers.published)}`} />
            <Kpi label="مشتری جدید" value={faInt(d.customers.newCustomers)} tone="text-success" />
            <Kpi label="مشتری تکراری" value={faInt(d.customers.repeatCustomers)} />
            <Kpi label="تخفیف پیشنهادها" value={faMoney(d.offers.discountGiven)} />
            <Kpi label="رزرو آغازشده / پرداخت‌شده" value={`${faInt(d.conversion.holds)} / ${faInt(d.conversion.paid)}`} />
          </section>

          <Panel title="کمپین‌ها و کوپن‌ها">
            {d.coupons.items.length === 0 ? (
              <EmptyNote>در این بازه کوپنی استفاده نشده است.</EmptyNote>
            ) : (
              <table className="w-full text-start text-[14px]">
                <thead className="text-[13px] text-ink-2"><tr><th className="py-2 text-start">کد</th><th className="text-start">کمپین</th><th className="text-start">مصرف</th><th className="text-start">تخفیف</th><th className="text-start">درآمد رزروها</th><th className="text-start">نرخ مصرف</th></tr></thead>
                <tbody>
                  {d.coupons.items.map((c) => (
                    <tr key={c.couponId} className="border-t border-line">
                      <td className="py-2 font-bold text-ink" dir="ltr">{c.code}</td><td>{c.campaignName}</td><td>{faInt(c.redemptions)}</td><td>{faMoney(c.discount)}</td><td>{faMoney(c.revenueImpact)}</td>
                      <td>{c.usageRate === null ? 'نامحدود' : faPercent(c.usageRate * 100)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </Panel>

          <div className="grid gap-5 lg:grid-cols-3">
            <Panel title="رزرو بر اساس ساعت">
              {d.byHour.every((h) => h.bookings === 0) ? <EmptyNote /> : <HBars rows={d.byHour.filter((h) => h.bookings > 0).map((h) => ({ key: String(h.hour), label: `${faInt(h.hour)}:۰۰`, value: h.bookings }))} format={faInt} />}
            </Panel>
            <Panel title="رزرو بر اساس رشته">
              {d.bySport.length === 0 ? <EmptyNote /> : <HBars rows={d.bySport.map((s) => ({ key: s.id, label: s.name, value: s.bookings }))} format={faInt} />}
            </Panel>
            <Panel title="رزرو بر اساس شهر">
              {d.byCity.length === 0 ? <EmptyNote /> : <HBars rows={d.byCity.map((s) => ({ key: s.id, label: s.name, value: s.bookings }))} format={faInt} />}
            </Panel>
          </div>
        </>
      )}
    </div>
  );
}
