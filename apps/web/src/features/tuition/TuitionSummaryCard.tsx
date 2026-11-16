import { useQuery } from '@tanstack/react-query';
import { CircleCheck } from 'lucide-react';
import { Link } from 'react-router';
import { Button } from '@/components/ui/button';
import { faMoney, faNum } from '@/lib/format';
import { cn } from '@/lib/utils';
import { fetchTuition, tuitionKeys, type TuitionRow } from './api';

/** Fallback when the API row has no `dueDay` (the API default, `TUITION_DUE_DAY`). */
const DUE_DAY = 10;
const monthOf = (r: TuitionRow) => r.periodName.split(' ')[0];

/** What the card shows: the oldest unpaid month (all its classes summed), or the current month when all is paid. */
export function tuitionSummary(rows: TuitionRow[]) {
  const unpaid = rows.filter((r) => r.status === 'unpaid').sort((a, b) => a.period.localeCompare(b.period));
  if (unpaid.length) {
    const period = unpaid[0].period;
    const same = unpaid.filter((r) => r.period === period);
    return {
      paid: false as const,
      month: monthOf(same[0]),
      amount: same.reduce((s, r) => s + r.amount, 0),
      overdue: !same[0].current,
      dueDay: same[0].dueDay ?? DUE_DAY,
    };
  }
  const current = rows.find((r) => r.current) ?? rows[0];
  return current ? { paid: true as const, month: monthOf(current) } : null;
}

/** Parent home «شهریه» card (board 05): the fee to pay now, its due date, and a pay link. */
export function TuitionSummaryCard({ studentId, payTo }: { studentId: string; payTo: string }) {
  const q = useQuery({ queryKey: tuitionKeys.list(studentId), queryFn: () => fetchTuition(studentId) });
  const s = q.data ? tuitionSummary(q.data) : null;
  if (!s) return null;
  return (
    <section aria-label="شهریه" className="flex items-center justify-between gap-3 rounded-card border border-line/70 bg-white p-4">
      {s.paid ? (
        <>
          <div className="flex min-w-0 items-center gap-3">
            <span className="grid size-10 shrink-0 place-items-center rounded-control bg-success-50 text-success">
              <CircleCheck className="size-5" aria-hidden="true" />
            </span>
            <p className="text-sm font-bold text-ink">شهریهٔ {s.month} پرداخت شده است</p>
          </div>
          <Button asChild variant="outline" size="sm">
            <Link to={payTo}>جزئیات</Link>
          </Button>
        </>
      ) : (
        <>
          <div className="min-w-0">
            <p className="text-caption font-normal text-ink-2">شهریهٔ {s.month}</p>
            <p className="text-[20px] leading-tight font-black text-ink">{faMoney(s.amount)}</p>
            <p className={cn('mt-0.5 text-caption', s.overdue ? 'text-danger' : 'text-warning')}>
              {s.overdue ? 'معوق · ' : ''}سررسید: {faNum(s.dueDay)} {s.month}
            </p>
          </div>
          <Button asChild className="shrink-0">
            <Link to={payTo}>پرداخت</Link>
          </Button>
        </>
      )}
    </section>
  );
}
