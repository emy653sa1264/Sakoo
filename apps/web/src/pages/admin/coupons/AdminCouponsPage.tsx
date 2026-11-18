import type { CouponStatus } from '@seko/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Copy, Pencil, Plus, Search, Ticket } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { EmptyState } from '@/components/common/EmptyState';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Progress } from '@/components/ui/progress';
import { Skeleton } from '@/components/ui/skeleton';
import { activateCoupon, couponKeys, fetchCoupons, isSpent, pauseCoupon, STATUS_LABEL, type CouponDto } from '@/features/coupons/api';
import { faDate, faMoney, faNum } from '@/lib/format';
import { normalizeSearch } from '@/lib/search';
import { cn } from '@/lib/utils';
import { copyText, CouponForm } from './CouponForm';

const TABS: (CouponStatus | undefined)[] = [undefined, 'active', 'paused', 'expired'];
const TONE: Record<CouponStatus, string> = { active: 'bg-success/10 text-success', paused: 'bg-warning/15 text-warning', expired: 'bg-surface text-ink-2' };

const discountText = (c: CouponDto) =>
  c.discountType === 'percentage'
    ? `${faNum(c.discountValue)}٪${c.maximumDiscountAmount ? ` تا ${faMoney(c.maximumDiscountAmount)}` : ''}`
    : `${faMoney(c.discountValue)} ثابت`;

type Dlg = { kind: 'create' } | { kind: 'bulk' } | { kind: 'edit'; coupon: CouponDto } | null;

/** Admin promotional coupons — design 04 (list with usage bars, status pills, new-coupon form, bulk generation). */
export default function AdminCouponsPage() {
  const qc = useQueryClient();
  const [status, setStatus] = useState<CouponStatus>();
  const [q, setQ] = useState('');
  const [dlg, setDlg] = useState<Dlg>(null);
  const list = useQuery({ queryKey: couponKeys.list(status, q), queryFn: () => fetchCoupons(status, q) });
  const rows = list.data?.items ?? [];
  const flip = useMutation({
    mutationFn: (v: { id: string; pause: boolean }) => (v.pause ? pauseCoupon(v.id) : activateCoupon(v.id)),
    onSuccess: () => { toast.success('وضعیت کوپن تغییر کرد.'); return qc.invalidateQueries({ queryKey: couponKeys.all }); },
    onError: (e) => toast.error((e as Error).message),
  });
  const close = () => setDlg(null);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-[26px] font-extrabold text-ink">کوپن‌های تبلیغاتی</h1>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" onClick={() => setDlg({ kind: 'bulk' })}>ساخت انبوه</Button>
          <Button onClick={() => setDlg({ kind: 'create' })}>
            <Plus data-icon="inline-start" aria-hidden="true" />
            کوپن جدید
          </Button>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <div role="group" aria-label="وضعیت" className="flex flex-wrap gap-2">
          {TABS.map((t) => (
            <button key={t ?? 'all'} type="button" aria-pressed={status === t} onClick={() => setStatus(t)} className={cn('h-10 rounded-pill border px-4 text-[13px] font-bold', status === t ? 'border-primary bg-primary text-white' : 'border-line bg-white text-ink-2 hover:bg-surface')}>
              {t ? STATUS_LABEL[t] : 'همه'}
            </button>
          ))}
        </div>
        <label className="relative flex h-11 w-full items-center rounded-control border border-line bg-white sm:ms-auto sm:w-72">
          <Search className="pointer-events-none absolute start-3.5 size-4 text-ink-2" aria-hidden="true" />
          <input type="search" aria-label="جستجوی کوپن" placeholder="نام کمپین یا کد" value={q} onChange={(e) => setQ(normalizeSearch(e.target.value))} className="h-full w-full bg-transparent ps-10 pe-3 text-sm outline-none" />
        </label>
      </div>

      {list.isLoading ? (
        <Skeleton className="h-64 rounded-card" />
      ) : list.isError ? (
        <p className="text-sm text-danger">{(list.error as Error).message}</p>
      ) : rows.length === 0 ? (
        <EmptyState className="bg-white" icon={Ticket} title="کوپنی وجود ندارد" description="با «کوپن جدید» یا «ساخت انبوه» اولین کمپین را بسازید." />
      ) : (
        <div className="overflow-x-auto rounded-card border border-line bg-white">
          <table className="w-full min-w-[720px] text-start text-sm">
            <thead className="text-[13px] text-ink-2">
              <tr>
                <th className="p-3 text-start font-bold">کمپین / کد</th>
                <th className="p-3 text-start font-bold">تخفیف</th>
                <th className="p-3 text-start font-bold">مصرف</th>
                <th className="p-3 text-start font-bold">اعتبار</th>
                <th className="p-3 text-start font-bold">وضعیت</th>
                <th className="p-3 text-start font-bold">عملیات</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((c) => {
                const dim = isSpent(c);
                const pct = c.totalUsageLimit ? (c.usedCount / c.totalUsageLimit) * 100 : c.usedCount ? 8 : 0;
                return (
                  <tr key={c.id} data-dimmed={dim} className={cn('border-t border-line', dim && 'opacity-55')}>
                    <td className="p-3">
                      <div className="font-bold text-ink">{c.campaignName}</div>
                      <div className="mt-0.5 flex items-center gap-1 text-[13px] text-ink-2">
                        <button type="button" aria-label={`کپی کد ${c.code}`} onClick={() => copyText(c.code, 'کد کپی شد.')} className="rounded p-1 hover:bg-surface">
                          <Copy className="size-3.5" aria-hidden="true" />
                        </button>
                        <span dir="ltr" className="font-mono">{c.code}</span>
                      </div>
                    </td>
                    <td className="p-3">{discountText(c)}</td>
                    <td className="p-3">
                      <div className="w-32">
                        <div className="text-[13px]">{`${faNum(c.usedCount)} / ${c.totalUsageLimit == null ? '∞' : faNum(c.totalUsageLimit)}`}</div>
                        <Progress aria-label={`مصرف ${c.code}`} value={pct} className="mt-1 h-1.5" />
                      </div>
                    </td>
                    <td className="p-3 text-[13px]">{new Date(c.expiresAt) <= new Date() ? `گذشته (${faDate(c.expiresAt, 'short')})` : `تا ${faDate(c.expiresAt)}`}</td>
                    <td className="p-3">
                      <span data-slot="status" className={cn('inline-flex rounded-pill px-3 py-1 text-xs font-bold', TONE[c.status])}>{STATUS_LABEL[c.status]}</span>
                    </td>
                    <td className="p-3">
                      <div className="flex flex-wrap items-center gap-2">
                        {c.status === 'active' && (
                          <Button size="sm" variant="outline" aria-label={`توقف ${c.code}`} disabled={flip.isPending} onClick={() => flip.mutate({ id: c.id, pause: true })}>توقف</Button>
                        )}
                        {c.status === 'paused' && (
                          <Button size="sm" variant="outline" aria-label={`فعال‌سازی ${c.code}`} disabled={flip.isPending} onClick={() => flip.mutate({ id: c.id, pause: false })}>فعال‌سازی</Button>
                        )}
                        <Button size="sm" variant="ghost" aria-label={`ویرایش ${c.code}`} onClick={() => setDlg({ kind: 'edit', coupon: c })}>
                          <Pencil data-icon="inline-start" aria-hidden="true" />
                          ویرایش
                        </Button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      <p className="text-[13px] text-ink-2">کپی کد برای ارسال با پیامک، ایمیل و پیام‌رسان‌ها · هر کوپن فقط برای رزرو فضا قابل استفاده است.</p>

      <Dialog open={dlg !== null} onOpenChange={(o) => !o && close()}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>{dlg?.kind === 'bulk' ? 'ساخت انبوه کوپن' : dlg?.kind === 'edit' ? 'ویرایش کوپن' : 'کوپن جدید'}</DialogTitle>
            <DialogDescription>
              {dlg?.kind === 'bulk' ? 'چند کد یکتا با قوانین یکسان بسازید.' : dlg?.kind === 'edit' ? 'کد و تعداد استفادهٔ قبلی تغییر نمی‌کند.' : 'قوانین کوپن را تعیین کنید.'}
            </DialogDescription>
          </DialogHeader>
          {dlg && <CouponForm key={dlg.kind === 'edit' ? dlg.coupon.id : dlg.kind} mode={dlg.kind} coupon={dlg.kind === 'edit' ? dlg.coupon : undefined} onDone={close} />}
        </DialogContent>
      </Dialog>
    </div>
  );
}
