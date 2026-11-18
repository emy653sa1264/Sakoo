import type { BookingStatus } from '@seko/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CalendarCheck, Search } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { EmptyState } from '@/components/common/EmptyState';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { Textarea } from '@/components/ui/textarea';
import { adminCancelBooking, bookingKeys, fetchAdminBookings, type BookingDto } from '@/features/bookings/api';
import { normalizeSearch } from '@/lib/search';
import { cn } from '@/lib/utils';
import { BookingStatusPill, bookingLine, refundNote } from '@/pages/bookings/parts';

const FILTERS: { id?: BookingStatus; label: string }[] = [
  { label: 'همه' },
  { id: 'pending', label: 'در انتظار' },
  { id: 'confirmed', label: 'تأییدشده' },
  { id: 'completed', label: 'انجام‌شده' },
  { id: 'cancelled', label: 'لغوشده' },
  { id: 'rejected', label: 'ردشده' },
];

function Row({ b }: { b: BookingDto }) {
  const qc = useQueryClient();
  const [cancelling, setCancelling] = useState(false);
  const [reason, setReason] = useState('');
  const cancel = useMutation({
    mutationFn: () => adminCancelBooking(b.id, reason.trim() || undefined),
    onSuccess: () => { toast.success('رزرو لغو و مبلغ بازگردانده شد.'); setCancelling(false); return qc.invalidateQueries({ queryKey: bookingKeys.all }); },
    onError: (e) => toast.error((e as Error).message),
  });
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
        </div>
        <div className="flex items-center gap-2">
          <BookingStatusPill b={b} />
          {open && !cancelling && <Button size="sm" variant="outline" className="text-danger" onClick={() => setCancelling(true)}>لغو رزرو</Button>}
        </div>
      </div>
      {cancelling && (
        <div className="mt-3 space-y-2">
          <label className="block text-sm font-bold text-ink" htmlFor={`cancel-${b.id}`}>دلیل لغو</label>
          <Textarea id={`cancel-${b.id}`} value={reason} maxLength={200} onChange={(e) => setReason(e.target.value)} />
          <p className="text-[13px] text-ink-2">لغو توسط مدیر همیشه با بازپرداخت کامل به کیف پول مشتری همراه است.</p>
          <div className="flex gap-2">
            <Button size="sm" variant="destructive" disabled={cancel.isPending} onClick={() => cancel.mutate()}>تأیید لغو</Button>
            <Button size="sm" variant="outline" onClick={() => setCancelling(false)}>انصراف</Button>
          </div>
        </div>
      )}
    </li>
  );
}

/** Admin «رزروها»: every booking, search by space or customer, cancel with a full refund (audited). */
export default function AdminBookingsPage() {
  const [status, setStatus] = useState<BookingStatus>();
  const [q, setQ] = useState('');
  const list = useQuery({ queryKey: bookingKeys.admin(status, q), queryFn: () => fetchAdminBookings(status, q) });
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-[26px] font-extrabold text-ink">رزروها</h1>
        <label className="relative flex h-11 w-full items-center rounded-control border border-line bg-white sm:w-72">
          <Search className="absolute start-3 size-4 text-ink-2" aria-hidden="true" />
          <input aria-label="جستجوی رزرو" value={q} onChange={(e) => setQ(normalizeSearch(e.target.value))} placeholder="نام فضا یا مشتری" className="h-full w-full bg-transparent ps-9 pe-3 text-sm outline-none" />
        </label>
      </div>
      <div className="flex flex-wrap gap-2" role="group" aria-label="فیلتر وضعیت">
        {FILTERS.map((f) => (
          <button key={f.label} type="button" aria-pressed={status === f.id} onClick={() => setStatus(f.id)} className={cn('h-9 rounded-pill border px-4 text-sm font-bold', status === f.id ? 'border-primary bg-primary text-white' : 'border-line bg-white text-ink')}>
            {f.label}
          </button>
        ))}
      </div>
      {list.isLoading ? (
        <Skeleton className="h-40 rounded-card" />
      ) : list.isError ? (
        <p className="text-sm text-danger">{(list.error as Error).message}</p>
      ) : list.data && list.data.items.length === 0 ? (
        <EmptyState className="bg-white" icon={CalendarCheck} title="رزروی پیدا نشد" />
      ) : (
        <ul className="divide-y divide-line rounded-card border border-line bg-white">{list.data?.items.map((b) => <Row key={b.id} b={b} />)}</ul>
      )}
    </div>
  );
}
