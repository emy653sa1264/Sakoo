import type { SpaceDto, SpaceStatus } from '@seko/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, Search, X } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router';
import { toast } from 'sonner';
import { EmptyState } from '@/components/common/EmptyState';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { Textarea } from '@/components/ui/textarea';
import { StoredImage } from '@/features/commerce/ui';
import { adminToggleSpace, approveSpace, fetchAdminSpaces, fileIdOf, PRICING_LABEL, rejectSpace, spaceKeys, STATUS_LABEL } from '@/features/spaces/api';
import { faMoney, faNum } from '@/lib/format';
import { normalizeSearch } from '@/lib/search';
import { cn } from '@/lib/utils';
import { SpaceStatusPill, useSportName } from '@/pages/spaces/parts';

const TABS: SpaceStatus[] = ['pending', 'published', 'rejected', 'inactive'];

/** Admin approval queue — design 04 (status chips, table, detail card with approve / edit / reject). */
export default function AdminSpacesPage() {
  const qc = useQueryClient();
  const [status, setStatus] = useState<SpaceStatus>('pending');
  const [q, setQ] = useState('');
  const [selected, setSelected] = useState<string>();
  const [rejecting, setRejecting] = useState(false);
  const [reason, setReason] = useState('');
  const sportName = useSportName();
  const list = useQuery({ queryKey: spaceKeys.admin(status, q), queryFn: () => fetchAdminSpaces(status, q) });
  const rows = list.data?.items ?? [];
  const current: SpaceDto | undefined = rows.find((r) => r.id === selected) ?? rows[0];

  const done = (msg: string) => {
    toast.success(msg);
    setRejecting(false);
    setReason('');
    setSelected(undefined);
    return qc.invalidateQueries({ queryKey: spaceKeys.adminAll });
  };
  const fail = (e: unknown) => toast.error((e as Error).message);
  const approve = useMutation({ mutationFn: (id: string) => approveSpace(id), onSuccess: () => done('فضا تأیید و منتشر شد.'), onError: fail });
  const reject = useMutation({ mutationFn: (v: { id: string; reason: string }) => rejectSpace(v.id, v.reason), onSuccess: () => done('فضا رد شد.'), onError: fail });
  const toggle = useMutation({ mutationFn: (v: { id: string; active: boolean }) => adminToggleSpace(v.id, v.active), onSuccess: () => done('وضعیت فضا تغییر کرد.'), onError: fail });
  const reasonOk = reason.trim().length >= 3;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-[26px] font-extrabold text-ink">فضاهای تمرینی</h1>
        <label className="relative flex h-11 w-full items-center rounded-control border border-line bg-white sm:w-72">
          <Search className="pointer-events-none absolute start-3.5 size-4 text-ink-2" aria-hidden="true" />
          <input type="search" aria-label="جستجوی فضا یا باشگاه" placeholder="نام فضا یا باشگاه" value={q} onChange={(e) => setQ(normalizeSearch(e.target.value))} className="h-full w-full bg-transparent ps-10 pe-3 text-sm outline-none" />
        </label>
      </div>
      <div role="group" aria-label="وضعیت" className="flex flex-wrap gap-2">
        {TABS.map((t) => (
          <button
            key={t}
            type="button"
            aria-pressed={status === t}
            onClick={() => { setStatus(t); setSelected(undefined); setRejecting(false); }}
            className={cn('h-10 rounded-pill border px-4 text-[13px] font-bold', status === t ? 'border-primary bg-primary text-white' : 'border-line bg-white text-ink-2 hover:bg-surface')}
          >
            {STATUS_LABEL[t]}
            {t === 'pending' && list.data ? ` ${faNum(list.data.pendingCount)}` : ''}
          </button>
        ))}
      </div>

      {list.isLoading ? (
        <Skeleton className="h-64 rounded-card" />
      ) : list.isError ? (
        <p className="text-sm text-danger">{(list.error as Error).message}</p>
      ) : rows.length === 0 ? (
        <EmptyState className="bg-white" icon={Check} title="موردی در این وضعیت نیست" description="فضاهای جدید پس از ارسال مالک اینجا نمایش داده می‌شوند." />
      ) : (
        <div className="grid gap-4 lg:grid-cols-[1.3fr_1fr]">
          <div className="overflow-x-auto rounded-card border border-line bg-white">
            <table className="w-full text-start text-sm">
              <thead className="text-[13px] text-ink-2">
                <tr>
                  <th className="p-3 text-start font-bold">فضا</th>
                  <th className="p-3 text-start font-bold">مالک</th>
                  <th className="p-3 text-start font-bold">رشته</th>
                  <th className="p-3 text-start font-bold">قیمت</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.id} className={cn('cursor-pointer border-t border-line', r.id === current?.id && 'bg-primary-50')} onClick={() => { setSelected(r.id); setRejecting(false); }}>
                    <td className="p-3 font-bold text-ink">
                      <button type="button" className="text-start" aria-label={`مشاهدهٔ ${r.name}`} onClick={() => setSelected(r.id)}>{r.name}</button>
                    </td>
                    <td className="p-3">{r.clubName ?? `مربی: ${r.ownerName}`}</td>
                    <td className="p-3">{sportName(r.sportId)}</td>
                    <td className="p-3">{faMoney(r.basePrice)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {current && (
            <aside aria-label="جزئیات فضا" className="space-y-3 rounded-card border border-line bg-white p-4">
              <div className="flex items-start justify-between gap-2">
                <h2 className="text-lg font-extrabold text-ink">
                  {current.name}
                  {current.clubName && <span className="font-bold text-ink-2"> · {current.clubName}</span>}
                </h2>
                <SpaceStatusPill status={current.status} />
              </div>
              <ul className="flex gap-2">
                {current.imageUrls.slice(0, 3).map((u, i) => (
                  <li key={u}><StoredImage fileId={fileIdOf(u)} seed={current.id + i} alt={`تصویر ${faNum(i + 1)} ${current.name}`} className="size-20 rounded-[12px]" /></li>
                ))}
              </ul>
              <p className="text-[13px] text-ink-2">
                {current.address} · ظرفیت {faNum(current.capacity)} · {faMoney(current.basePrice)} / {PRICING_LABEL[current.pricingType]}
              </p>
              {current.description && <p className="text-sm text-ink">{current.description}</p>}
              {current.rejectionReason && <p className="text-[13px] text-danger">دلیل رد: {current.rejectionReason}</p>}

              {current.status === 'pending' && !rejecting && (
                <div className="flex flex-wrap gap-2">
                  <Button className="bg-success hover:bg-success/90" disabled={approve.isPending} onClick={() => approve.mutate(current.id)}>تأیید و انتشار</Button>
                  <Button asChild variant="outline"><Link to={`/admin/spaces/${current.id}/edit`}>ویرایش</Link></Button>
                  <Button variant="outline" className="border-danger/40 text-danger" onClick={() => setRejecting(true)}>
                    <X data-icon="inline-start" aria-hidden="true" />
                    رد
                  </Button>
                </div>
              )}
              {current.status === 'pending' && rejecting && (
                <div className="space-y-2">
                  <label htmlFor="reject-reason" className="block text-sm font-bold text-ink after:ms-0.5 after:text-danger after:content-['*']">دلیل رد (اجباری، برای مالک نمایش داده می‌شود)</label>
                  <Textarea id="reject-reason" aria-required rows={3} maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} />
                  <div className="flex gap-2">
                    <Button variant="destructive" disabled={!reasonOk || reject.isPending} onClick={() => reject.mutate({ id: current.id, reason: reason.trim() })}>تأیید رد فضا</Button>
                    <Button variant="outline" onClick={() => setRejecting(false)}>انصراف</Button>
                  </div>
                </div>
              )}
              {(current.status === 'published' || current.status === 'inactive') && (
                <div className="flex flex-wrap gap-2">
                  <Button variant="outline" disabled={toggle.isPending} onClick={() => toggle.mutate({ id: current.id, active: current.status === 'inactive' })}>
                    {current.status === 'inactive' ? 'فعال‌سازی' : 'غیرفعال‌سازی'}
                  </Button>
                  <Button asChild variant="outline"><Link to={`/admin/spaces/${current.id}/edit`}>ویرایش</Link></Button>
                </div>
              )}
            </aside>
          )}
        </div>
      )}
    </div>
  );
}
