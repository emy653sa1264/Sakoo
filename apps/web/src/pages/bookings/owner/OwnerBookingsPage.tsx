import { Link } from 'react-router';
import type { BookingStatus } from '@seko/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CalendarCheck } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { EmptyState } from '@/components/common/EmptyState';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { Textarea } from '@/components/ui/textarea';
import { bookingKeys, confirmBooking, fetchOwnerBookings, rejectBooking, type BookingDto } from '@/features/bookings/api';
import { cn } from '@/lib/utils';
import { BookingStatusPill, bookingLine, refundNote } from '../parts';

const FILTERS: { id?: BookingStatus; label: string }[] = [
  { label: 'همه' },
  { id: 'pending', label: 'در انتظار تأیید' },
  { id: 'confirmed', label: 'تأییدشده' },
  { id: 'completed', label: 'انجام‌شده' },
  { id: 'rejected', label: 'ردشده' },
  { id: 'cancelled', label: 'لغوشده' },
];

function Row({ b }: { b: BookingDto }) {
  const qc = useQueryClient();
  const [rejecting, setRejecting] = useState(false);
  const [reason, setReason] = useState('');
  const done = (msg: string) => { toast.success(msg); setRejecting(false); setReason(''); return qc.invalidateQueries({ queryKey: bookingKeys.all }); };
  const fail = (e: unknown) => toast.error((e as Error).message);
  const confirm = useMutation({ mutationFn: () => confirmBooking(b.id), onSuccess: () => done('رزرو تأیید شد.'), onError: fail });
  const reject = useMutation({ mutationFn: () => rejectBooking(b.id, reason.trim()), onSuccess: () => done('رزرو رد شد و مبلغ بازگردانده شد.'), onError: fail });
  const open = b.status === 'pending' || b.status === 'confirmed';
  const note = refundNote(b);
  return (
    <li className="p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[15px] font-extrabold text-ink">{b.spaceName}</p>
          <p className="mt-0.5 text-[13px] text-ink-2">{b.customerName}</p>
          <p className="mt-0.5 text-[13px] text-ink-2">{bookingLine(b)}</p>
          {note && <p className="mt-0.5 text-[13px] text-ink-2">{note}</p>}
          {b.rejectionReason && <p className="mt-0.5 text-[13px] text-danger">دلیل رد: {b.rejectionReason}</p>}
        </div>
        <BookingStatusPill b={b} />
      </div>
      {open && !rejecting && (
        <div className="mt-3 flex gap-2">
          {b.status === 'pending' && <Button size="sm" disabled={confirm.isPending} onClick={() => confirm.mutate()}>تأیید رزرو</Button>}
          <Button size="sm" variant="outline" className="text-danger" onClick={() => setRejecting(true)}>رد رزرو</Button>
        </div>
      )}
      {rejecting && (
        <div className="mt-3 space-y-2">
          <label className="block text-sm font-bold text-ink" htmlFor={`reason-${b.id}`}>دلیل رد</label>
          <Textarea id={`reason-${b.id}`} value={reason} maxLength={200} onChange={(e) => setReason(e.target.value)} placeholder="دلیل را برای مشتری بنویسید (حداقل ۳ نویسه)" />
          <p className="text-[13px] text-ink-2">مبلغ پرداختی به‌طور کامل به کیف پول مشتری برمی‌گردد.</p>
          <div className="flex gap-2">
            <Button size="sm" variant="destructive" disabled={reason.trim().length < 3 || reject.isPending} onClick={() => reject.mutate()}>ثبت رد</Button>
            <Button size="sm" variant="outline" onClick={() => setRejecting(false)}>انصراف</Button>
          </div>
        </div>
      )}
    </li>
  );
}

/** Owner «رزروها» (club manager / coach) — design 03 nav item: bookings of my spaces with confirm / reject. */
export default function OwnerBookingsPage() {
  const [status, setStatus] = useState<BookingStatus>();
  const q = useQuery({ queryKey: bookingKeys.owner(status), queryFn: () => fetchOwnerBookings(status) });
  return (
    <div className="space-y-5">
      <h1 className="text-[26px] font-extrabold text-ink">رزروها</h1>
      <div className="flex flex-wrap gap-2" role="group" aria-label="فیلتر وضعیت">
        {FILTERS.map((f) => (
          <button
            key={f.label}
            type="button"
            aria-pressed={status === f.id}
            onClick={() => setStatus(f.id)}
            className={cn('h-9 rounded-pill border px-4 text-sm font-bold', status === f.id ? 'border-primary bg-primary text-white' : 'border-line bg-white text-ink')}
          >
            {f.label}
          </button>
        ))}
      </div>
      {q.isLoading ? (
        <Skeleton className="h-40 rounded-card" />
      ) : q.isError ? (
        <p className="text-sm text-danger">{(q.error as Error).message}</p>
      ) : q.data && q.data.items.length === 0 ? (
        <EmptyState className="bg-white" icon={CalendarCheck} title="رزروی ثبت نشده است" description="وقتی مشتری‌ها ساعتی از فضای شما را رزرو و پرداخت کنند، اینجا می‌بینید." action={<Button asChild><Link to="../offers" relative="path">ساخت پیشنهاد تخفیفی</Link></Button>} />
      ) : (
        <ul className="divide-y divide-line rounded-card border border-line bg-white">{q.data?.items.map((b) => <Row key={b.id} b={b} />)}</ul>
      )}
    </div>
  );
}
