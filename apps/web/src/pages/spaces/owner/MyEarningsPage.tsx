import type { EarningStatus } from '@seko/shared';
import { useQuery } from '@tanstack/react-query';
import { Check, Clock3, Wallet, X, type LucideIcon } from 'lucide-react';
import { useState } from 'react';
import { EmptyState } from '@/components/common/EmptyState';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { EARNING_STATUS_LABEL, earningKeys, fetchMyEarnings } from '@/features/earnings/api';
import { Pill } from '@/features/commerce/ui';
import { faDate, faMoney, faNum } from '@/lib/format';
import { cn } from '@/lib/utils';

const PAGE_SIZE = 10;
const TONE: Record<EarningStatus, 'warning' | 'success' | 'neutral'> = { pending: 'warning', settled: 'success', void: 'neutral' };
const ICON: Record<EarningStatus, LucideIcon> = { pending: Clock3, settled: Check, void: X };

function Stat({ label, value, tone }: { label: string; value: string; tone?: string }) {
  return (
    <div className="rounded-card bg-white p-4 shadow-card">
      <p className="text-[13px] text-ink-2">{label}</p>
      <p className={cn('mt-1 text-[22px] font-extrabold text-ink', tone)}>{value}</p>
    </div>
  );
}

/** Owner «درآمد من» (design 03, top cards): net earnings after SEKO's commission, per booking, with a date filter. */
export default function MyEarningsPage() {
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [page, setPage] = useState(1);
  const q = { ...(from ? { from } : {}), ...(to ? { to } : {}), page, pageSize: PAGE_SIZE };
  const list = useQuery({ queryKey: earningKeys.mine(q), queryFn: () => fetchMyEarnings(q) });
  const d = list.data;
  const pages = d ? Math.max(1, Math.ceil(d.total / d.pageSize)) : 1;
  const dateInput = 'h-11 rounded-control border border-line bg-white px-3 text-sm text-ink';
  return (
    <div className="space-y-5">
      <h1 className="text-[26px] font-extrabold text-ink">درآمد من</h1>
      <div className="flex flex-wrap items-end gap-3">
        <label className="text-sm font-bold text-ink">
          از تاریخ
          <input aria-label="از تاریخ" type="date" dir="ltr" value={from} onChange={(e) => { setFrom(e.target.value); setPage(1); }} className={cn(dateInput, 'mt-1 block')} />
        </label>
        <label className="text-sm font-bold text-ink">
          تا تاریخ
          <input aria-label="تا تاریخ" type="date" dir="ltr" value={to} onChange={(e) => { setTo(e.target.value); setPage(1); }} className={cn(dateInput, 'mt-1 block')} />
        </label>
        {(from || to) && <Button variant="outline" size="sm" onClick={() => { setFrom(''); setTo(''); setPage(1); }}>حذف فیلتر</Button>}
      </div>
      {list.isLoading ? (
        <Skeleton className="h-40 rounded-card" />
      ) : list.isError ? (
        <p className="text-sm text-danger">{(list.error as Error).message}</p>
      ) : d ? (
        <>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Stat label="رزروهای پرداخت‌شده" value={faNum(d.summary.bookings)} />
            <Stat label="کارمزد سکو" value={`-${faMoney(d.summary.commissionPaid)}`} tone="text-danger" />
            <Stat label="در انتظار واریز" value={faMoney(d.summary.pending)} />
            <Stat label="واریزشده به کیف پول" value={faMoney(d.summary.settled)} tone="text-success" />
          </div>
          <p className="text-[13px] text-ink-2">درآمد هر رزرو پس از پایان جلسه به کیف پول شما واریز می‌شود. تغییر کارمزد فقط روی رزروهای بعدی اثر دارد.</p>
          {d.items.length === 0 ? (
            <EmptyState className="bg-white" icon={Wallet} title="هنوز درآمدی ثبت نشده" description="با پرداخت اولین رزرو، درآمد آن اینجا نمایش داده می‌شود." />
          ) : (
            <ul className="divide-y divide-line rounded-card bg-white shadow-card" aria-label="درآمد رزروها">
              {d.items.map((e) => (
                <li key={e.id} className="flex flex-wrap items-center justify-between gap-3 p-4">
                  <div className="min-w-0">
                    <p className="text-[15px] font-extrabold text-ink">{e.spaceName}</p>
                    <p className="mt-0.5 text-[13px] text-ink-2">{faDate(e.date)} · ساعت {faNum(e.start)}</p>
                    <p className="mt-0.5 text-[13px] text-ink-2">
                      مبلغ رزرو {faMoney(e.gross)} · کارمزد {faNum(e.commissionPercent)}٪ ({faMoney(e.commissionAmount)})
                    </p>
                  </div>
                  <div className="flex items-center gap-3">
                    <span className="text-[16px] font-extrabold text-success">{faMoney(e.ownerAmount)}</span>
                    <Pill icon={ICON[e.status]} tone={TONE[e.status]}>{EARNING_STATUS_LABEL[e.status]}</Pill>
                  </div>
                </li>
              ))}
            </ul>
          )}
          {pages > 1 && (
            <div className="flex items-center justify-center gap-3">
              <Button size="sm" variant="outline" disabled={page <= 1} onClick={() => setPage(page - 1)}>قبلی</Button>
              <span className="text-sm text-ink-2">صفحهٔ {faNum(page)} از {faNum(pages)}</span>
              <Button size="sm" variant="outline" disabled={page >= pages} onClick={() => setPage(page + 1)}>بعدی</Button>
            </div>
          )}
        </>
      ) : null}
    </div>
  );
}
