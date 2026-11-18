import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ClipboardList } from 'lucide-react';
import { Link } from 'react-router';
import { toast } from 'sonner';
import { EmptyState } from '@/components/common/EmptyState';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { Pill } from '@/features/commerce/ui';
import { goToGateway } from '@/features/commerce/redirect';
import { cancelMyRegistration, compKeys, faIsoDate, fetchMyRegistrations, PAY_STATUS_LABEL, payRegistration, REG_STATUS_LABEL } from '@/features/competitions/api';
import { faDate, faMoney, faTime } from '@/lib/format';
import { cn } from '@/lib/utils';
import { WRAP } from './parts';

const TONE = { pending_payment: 'warning', registered: 'success', cancelled: 'neutral', expired: 'neutral' } as const;

/** /competitions/my — «ثبت‌نام‌های من»: status, payment, refund, pay a held registration, cancel. */
export default function MyRegistrationsPage() {
  const qc = useQueryClient();
  const list = useQuery({ queryKey: compKeys.mine, queryFn: fetchMyRegistrations });
  const refresh = () => qc.invalidateQueries({ queryKey: compKeys.all });
  const fail = (e: unknown) => toast.error((e as Error).message);
  const cancel = useMutation({ mutationFn: (rid: string) => cancelMyRegistration(rid), onSuccess: () => { toast.success('ثبت‌نام لغو شد و هزینه به کیف پول برگشت.'); return refresh(); }, onError: fail });
  const pay = useMutation({
    mutationFn: (v: { rid: string; payWith: 'wallet' | 'gateway' }) => payRegistration(v.rid, v.payWith),
    onSuccess: (r) => {
      refresh();
      if (r.redirectUrl) return goToGateway(r.redirectUrl);
      toast.success('پرداخت انجام شد.');
    },
    onError: fail,
  });

  return (
    <div className={cn(WRAP, 'max-w-3xl py-8 sm:py-10')}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-[26px] font-extrabold text-ink">ثبت‌نام‌های من</h1>
        <Button asChild variant="outline" size="sm"><Link to="/competitions/cards">کارت‌های دیجیتال</Link></Button>
      </div>
      {list.isLoading ? (
        <Skeleton className="mt-4 h-40 rounded-card" />
      ) : list.isError ? (
        <p className="mt-4 text-sm text-danger">{(list.error as Error).message}</p>
      ) : !list.data?.length ? (
        <EmptyState className="mt-4 bg-white" icon={ClipboardList} title="هنوز در مسابقه‌ای ثبت‌نام نکرده‌اید" action={<Button asChild><Link to="/competitions">دیدن مسابقات</Link></Button>} />
      ) : (
        <ul className="mt-4 space-y-3">
          {list.data.map((r) => (
            <li key={r.id} className="rounded-card border border-line bg-white p-4">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <Link to={`/competitions/${encodeURIComponent(r.competitionId)}`} className="text-[16px] font-extrabold text-ink hover:text-primary">{r.competitionTitle}</Link>
                  <p className="mt-0.5 text-sm text-ink-2">{r.athleteName} · {faIsoDate(r.eventDate)}</p>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  <Pill icon={ClipboardList} tone={TONE[r.status]}>{REG_STATUS_LABEL[r.status]}</Pill>
                  <span className="inline-flex h-7 items-center rounded-pill bg-surface px-3 text-[13px] font-semibold text-ink-2">{PAY_STATUS_LABEL[r.paymentStatus]}</span>
                </div>
              </div>
              <dl className="mt-3 grid grid-cols-2 gap-2 text-sm sm:grid-cols-4">
                <div><dt className="text-ink-2">هزینه</dt><dd className="font-bold text-ink">{r.fee === 0 ? 'رایگان' : faMoney(r.fee)}</dd></div>
                <div><dt className="text-ink-2">دسته</dt><dd className="font-bold text-ink">{r.category?.label ?? '—'}</dd></div>
                {r.eligibility === 'ineligible' && <div className="col-span-2 font-bold text-danger">وزن‌کشی: خارج از دسته‌های وزنی</div>}
                {r.refundAmount ? <div><dt className="text-ink-2">بازپرداخت</dt><dd className="font-bold text-success">{faMoney(r.refundAmount)}</dd></div> : null}
                {r.status === 'pending_payment' && r.holdExpiresAt && <div><dt className="text-ink-2">مهلت پرداخت</dt><dd className="font-bold text-ink">{faTime(r.holdExpiresAt)} · {faDate(r.holdExpiresAt)}</dd></div>}
              </dl>
              <div className="mt-3 flex flex-wrap gap-2">
                {r.status === 'pending_payment' && (
                  <>
                    <Button size="sm" disabled={pay.isPending} onClick={() => pay.mutate({ rid: r.id, payWith: 'wallet' })}>پرداخت از کیف پول</Button>
                    <Button size="sm" variant="outline" disabled={pay.isPending} onClick={() => pay.mutate({ rid: r.id, payWith: 'gateway' })}>پرداخت از درگاه</Button>
                  </>
                )}
                {(r.status === 'pending_payment' || r.status === 'registered') && (
                  <Button size="sm" variant="outline" disabled={cancel.isPending} onClick={() => { if (window.confirm('ثبت‌نام لغو شود؟')) cancel.mutate(r.id); }}>لغو ثبت‌نام</Button>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
