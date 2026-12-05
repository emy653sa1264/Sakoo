import { Stepper } from '@/components/common/Stepper';
import type { BookingDto } from '@seko/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CalendarCheck } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router';
import { toast } from 'sonner';
import { EmptyState } from '@/components/common/EmptyState';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { bookingKeys, cancelBooking, fetchMyBookings, payBooking, type BookingTab } from '@/features/bookings/api';
import { goToGateway } from '@/features/commerce/redirect';
import { cn } from '@/lib/utils';
import { WRAP } from '../spaces/parts';
import { BookingStatusPill, bookingLine, refundNote } from './parts';

const TABS: { id: BookingTab; label: string }[] = [
  { id: 'upcoming', label: 'پیش‌رو' },
  { id: 'past', label: 'گذشته' },
  { id: 'cancelled', label: 'لغوشده' },
];

function BookingCard({ b, tab }: { b: BookingDto; tab: BookingTab }) {
  const qc = useQueryClient();
  const [confirming, setConfirming] = useState(false);
  const done = () => qc.invalidateQueries({ queryKey: bookingKeys.all });
  const fail = (e: unknown) => toast.error((e as Error).message);
  const cancel = useMutation({ mutationFn: () => cancelBooking(b.id), onSuccess: () => { toast.success('رزرو لغو شد.'); setConfirming(false); return done(); }, onError: fail });
  const pay = useMutation({
    mutationFn: (w: 'wallet' | 'gateway') => payBooking(b.id, w),
    onSuccess: (r) => ('redirectUrl' in r ? goToGateway(r.redirectUrl) : (toast.success('پرداخت انجام شد.'), done())),
    onError: fail,
  });
  const held = b.status === 'pending' && b.paymentStatus === 'unpaid';
  const note = refundNote(b);
  return (
    <article className="rounded-card border border-line bg-white p-4">
      <div className="flex items-start justify-between gap-3">
        <h3 className="text-[16px] font-extrabold text-ink">{b.spaceName}{b.clubName && <span className="font-bold text-ink-2"> · {b.clubName}</span>}</h3>
        <BookingStatusPill b={b} />
      </div>
      <p className="mt-1.5 text-[13px] text-ink-2">{bookingLine(b)}</p>
      {note && <p className="mt-1 text-[13px] text-ink-2">{note}</p>}
      {b.rejectionReason && <p className="mt-1 text-[13px] text-danger">دلیل: {b.rejectionReason}</p>}

      {tab === 'upcoming' && (
        <Stepper variant="bar" className="mt-3" steps={['پرداخت', 'تأیید مالک', 'برگزاری جلسه']} current={held ? 0 : b.status === 'pending' ? 1 : 2} />
      )}

      {tab === 'upcoming' && !confirming && (
        <div className="mt-3 flex flex-wrap gap-2">
          {held && (
            <>
              <Button size="sm" disabled={pay.isPending} onClick={() => pay.mutate('wallet')}>پرداخت با کیف پول</Button>
              <Button size="sm" variant="outline" disabled={pay.isPending} onClick={() => pay.mutate('gateway')}>پرداخت با درگاه</Button>
            </>
          )}
          <Button size="sm" variant="outline" className="text-danger" onClick={() => setConfirming(true)}>لغو رزرو</Button>
        </div>
      )}
      {confirming && (
        <div className="mt-3 rounded-control bg-danger/5 p-3">
          <p className="text-[13px] leading-6 text-ink">
            {held
              ? 'این رزرو هنوز پرداخت نشده است و با لغو، ساعت آزاد می‌شود.'
              : 'لغو رایگان تا مهلت تعیین‌شده پیش از شروع ممکن است و مبلغ به کیف پول برمی‌گردد؛ پس از آن مبلغی بازگردانده نمی‌شود.'}
          </p>
          <div className="mt-2 flex gap-2">
            <Button size="sm" variant="destructive" disabled={cancel.isPending} onClick={() => cancel.mutate()}>تأیید لغو</Button>
            <Button size="sm" variant="outline" onClick={() => setConfirming(false)}>انصراف</Button>
          </div>
        </div>
      )}
    </article>
  );
}

/** /bookings — design 02 «رزروهای من»: tabs پیش‌رو / گذشته / لغوشده with status pills and cancellation. */
export default function MyBookingsPage() {
  const [tab, setTab] = useState<BookingTab>('upcoming');
  const q = useQuery({ queryKey: bookingKeys.mine(tab), queryFn: () => fetchMyBookings(tab) });
  return (
    <div className={cn(WRAP, 'max-w-2xl py-6 sm:py-10')}>
      <h1 className="text-[26px] font-extrabold text-ink">رزروهای من</h1>
      <div role="tablist" aria-label="وضعیت رزروها" className="mt-4 flex gap-2">
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={tab === t.id}
            onClick={() => setTab(t.id)}
            className={cn('h-10 rounded-pill border px-5 text-sm font-bold', tab === t.id ? 'border-primary bg-primary text-white' : 'border-line bg-white text-ink')}
          >
            {t.label}
          </button>
        ))}
      </div>
      <div className="mt-4 space-y-3" role="tabpanel">
        {q.isLoading ? (
          <Skeleton className="h-28 rounded-card" />
        ) : q.isError ? (
          <p className="text-sm text-danger">{(q.error as Error).message}</p>
        ) : q.data && q.data.items.length === 0 ? (
          <EmptyState className="bg-white" icon={CalendarCheck} title="رزروی در این بخش نیست" description="فضای تمرینی مناسب را پیدا کنید و ساعت رزرو کنید." action={<Button asChild><Link to="/spaces">فضاهای تمرینی</Link></Button>} />
        ) : (
          q.data?.items.map((b) => <BookingCard key={b.id} b={b} tab={tab} />)
        )}
      </div>
    </div>
  );
}
