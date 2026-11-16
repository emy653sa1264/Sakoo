import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CircleCheck, CreditCard, Loader2, ReceiptText, Wallet } from 'lucide-react';
import { useState } from 'react';
import { EmptyState } from '@/components/common/EmptyState';
import { FormAlert } from '@/components/auth/fields';
import { Button } from '@/components/ui/button';
import { goToGateway } from '@/features/commerce/redirect';
import { QueryGate } from '@/features/family/ui';
import { faDate, faMoney, faNum } from '@/lib/format';
import { cn } from '@/lib/utils';
import { fetchTuition, payTuition, tuitionKeys, type TuitionRow } from './api';

function FeeCard({ row, studentId }: { row: TuitionRow; studentId?: string }) {
  const qc = useQueryClient();
  const [error, setError] = useState<string>();
  const pay = useMutation({
    mutationFn: (payWith: 'wallet' | 'gateway') => payTuition({ classId: row.classId, ...(studentId ? { studentId } : {}), period: row.period, payWith }),
    onMutate: () => setError(undefined),
    onSuccess: (r) => {
      if ('redirectUrl' in r) return goToGateway(r.redirectUrl);
      void qc.invalidateQueries({ queryKey: tuitionKeys.all });
      void qc.invalidateQueries({ queryKey: ['wallet'] });
    },
    onError: (e: Error) => setError(e.message),
  });
  const paid = row.status === 'paid';
  const period = faNum(row.periodName);
  const label = `${row.classTitle} — ${period}`;
  return (
    <article aria-label={label} className="min-w-0 rounded-card border border-line/70 bg-white p-4 sm:p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-base font-bold text-ink">{row.classTitle}</h2>
          <p className="mt-0.5 text-caption font-normal text-ink-2">
            {period}
            {row.coachName ? ` · مربی: ${row.coachName}` : ''}
          </p>
        </div>
        <span
          className={cn(
            'inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-caption font-bold',
            paid ? 'bg-success-50 text-success' : row.current ? 'bg-warning-50 text-warning' : 'bg-danger-50 text-danger',
          )}
        >
          {paid && <CircleCheck className="size-3.5" aria-hidden="true" />}
          {paid ? 'پرداخت‌شده' : row.current ? 'در انتظار پرداخت' : 'معوق'}
        </span>
      </div>
      <div className="mt-3 flex flex-wrap items-end justify-between gap-3">
        <p className="text-lg font-black text-ink">{faMoney(row.amount)}</p>
        {paid && row.paidAt && <p className="text-caption font-normal text-ink-2">{`پرداخت در ${faDate(row.paidAt)}`}</p>}
      </div>
      {!paid && (
        <div className="mt-4 grid grid-cols-1 gap-2 min-[400px]:grid-cols-2">
          <Button onClick={() => pay.mutate('wallet')} disabled={pay.isPending} aria-busy={pay.isPending || undefined}>
            {pay.isPending && pay.variables === 'wallet' ? <Loader2 className="animate-spin" aria-hidden="true" /> : <Wallet aria-hidden="true" />}
            پرداخت از کیف پول
          </Button>
          <Button variant="outline" onClick={() => pay.mutate('gateway')} disabled={pay.isPending}>
            {pay.isPending && pay.variables === 'gateway' ? <Loader2 className="animate-spin" aria-hidden="true" /> : <CreditCard aria-hidden="true" />}
            پرداخت آنلاین
          </Button>
        </div>
      )}
      {error && <FormAlert className="mt-3">{error}</FormAlert>}
    </article>
  );
}

/** Monthly class fees (previous and current Jalali month) with wallet / gateway payment (p13 tuition API). */
export function TuitionList({ studentId }: { studentId?: string }) {
  const q = useQuery({ queryKey: tuitionKeys.list(studentId), queryFn: () => fetchTuition(studentId) });
  const rows = q.data ?? [];
  const ordered = [...rows].sort((a, b) => Number(a.status === 'paid') - Number(b.status === 'paid') || b.period.localeCompare(a.period));
  return (
    <QueryGate isLoading={q.isLoading} error={q.error} retry={() => q.refetch()}>
      {rows.length === 0 ? (
        <EmptyState
          className="bg-white"
          icon={ReceiptText}
          title="شهریه‌ای برای پرداخت نیست"
          description="شهریهٔ کلاس‌هایی که در آن‌ها ثبت‌نام شده‌اید هر ماه اینجا نمایش داده می‌شود."
        />
      ) : (
        <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
          {ordered.map((r) => (
            <FeeCard key={`${r.classId}:${r.period}`} row={r} studentId={studentId} />
          ))}
        </div>
      )}
    </QueryGate>
  );
}
