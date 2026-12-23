import { RevenueServiceLabels, type RevenueReportDto } from '@seko/shared';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { LoadError, Loading, Panel } from '@/features/coach/ui';
import { api } from '@/lib/api';
import { faMoney, faNum } from '@/lib/format';

const MONEY = ['gross', 'coach', 'judges', 'others', 'platform'] as const;
const dateInput = 'h-11 rounded-control border border-line bg-white px-3 text-sm text-ink';

/** What every section sold and who got it, from the revenue engine's own ledger. */
export function RevenueReport() {
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const range = { ...(from ? { from } : {}), ...(to ? { to } : {}) };
  const q = useQuery({ queryKey: ['revenue-report', range], queryFn: () => api<RevenueReportDto>('/admin/revenue/report', { query: range }) });
  const d = q.data;
  return (
    <Panel title="درآمد هر بخش و سهم هر طرف" subtitle="فقط پرداخت‌های نهایی‌شده؛ درآمد مسابقه و رزرو پس از برگزاری ثبت می‌شود.">
      <div className="mb-3 flex flex-wrap gap-3">
        <input aria-label="گزارش بخش‌ها از تاریخ" type="date" dir="ltr" value={from} onChange={(e) => setFrom(e.target.value)} className={dateInput} />
        <input aria-label="گزارش بخش‌ها تا تاریخ" type="date" dir="ltr" value={to} onChange={(e) => setTo(e.target.value)} className={dateInput} />
      </div>
      {q.isLoading ? <Loading className="min-h-32" /> : !d ? <LoadError error={q.error} /> : !d.rows.length ? <p className="text-sm text-ink-2">در این بازه فروشی ثبت نشده است.</p> : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm whitespace-nowrap text-ink">
            <thead className="text-ink-2"><tr>{['بخش', 'تعداد', 'مبلغ کل', 'مربی', 'داوران', 'فروشنده، برگزارکننده و دیگران', 'سکو'].map((h) => <th key={h} className="px-2 py-2 text-start">{h}</th>)}</tr></thead>
            <tbody>
              {d.rows.map((r) => (
                <tr key={r.service} className="border-t border-line">
                  <th scope="row" className="px-2 py-2 text-start">{RevenueServiceLabels[r.service]}</th>
                  <td className="px-2">{faNum(r.count)}</td>
                  {MONEY.map((k) => <td key={k} className="px-2">{faMoney(r[k])}</td>)}
                </tr>
              ))}
              <tr className="border-t-2 border-line font-extrabold">
                <th scope="row" className="px-2 py-2 text-start">جمع</th>
                <td className="px-2">{faNum(d.total.count)}</td>
                {MONEY.map((k) => <td key={k} className="px-2">{faMoney(d.total[k])}</td>)}
              </tr>
            </tbody>
          </table>
        </div>
      )}
    </Panel>
  );
}
