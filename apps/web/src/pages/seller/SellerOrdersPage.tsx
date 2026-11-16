import { normalizePersianText, OrderPartStatus, OrderPartStatusLabels, toAsciiDigits } from '@seko/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { PackageCheck, ReceiptText, Truck } from 'lucide-react';
import { useState } from 'react';
import { Field } from '@/components/auth/fields';
import { EmptyState } from '@/components/common/EmptyState';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { Textarea } from '@/components/ui/textarea';
import { card, PageTitle, PartStatusBadge } from '@/features/commerce/ui';
import { fetchSellerOrders, sellerCancel, sellerKeys, sellerProcess, sellerShip, type SellerOrderDto } from '@/features/seller/api';
import { faDate, faMoney, faNum } from '@/lib/format';
import { cn } from '@/lib/utils';
import { ConfirmDialog, errText, FilterSelect, LoadMore, usePagedList } from '@/pages/admin/commerce/parts';
import { ShippingBlock } from '@/pages/shop/OrderPage';

function ShipDialog({ order, open, onOpenChange }: { order: SellerOrderDto; open: boolean; onOpenChange: (o: boolean) => void }) {
  const qc = useQueryClient();
  const [code, setCode] = useState('');
  const [error, setError] = useState<string>();
  const m = useMutation({
    mutationFn: (c: string) => sellerShip(order.id, c),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['seller'] });
      onOpenChange(false);
    },
  });
  const submit = () => {
    const c = toAsciiDigits(code).trim();
    if (!c) return setError('کد رهگیری را وارد کنید.');
    setError(undefined);
    m.mutate(c);
  };
  return (
    <ConfirmDialog
      open={open}
      onOpenChange={onOpenChange}
      title={`ثبت ارسال سفارش ${faNum(order.number)}`}
      description="کد رهگیری پست یا پیک برای خریدار فرستاده می‌شود."
      confirmLabel="ثبت ارسال"
      busy={m.isPending}
      error={m.error ? errText(m.error) : undefined}
      onConfirm={submit}
    >
      <Field label="کد رهگیری مرسوله" required error={error}>
        {(p) => <Input {...p} className="h-11 text-end" dir="ltr" maxLength={60} value={faNum(code)} onChange={(e) => setCode(e.target.value)} />}
      </Field>
    </ConfirmDialog>
  );
}

function CancelDialog({ order, open, onOpenChange }: { order: SellerOrderDto; open: boolean; onOpenChange: (o: boolean) => void }) {
  const qc = useQueryClient();
  const [reason, setReason] = useState('');
  const [error, setError] = useState<string>();
  const m = useMutation({
    mutationFn: (r: string) => sellerCancel(order.id, r),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['seller'] });
      onOpenChange(false);
    },
  });
  const submit = () => {
    const r = normalizePersianText(reason).trim();
    if (r.length < 2) return setError('دلیل لغو را بنویسید.');
    setError(undefined);
    m.mutate(r);
  };
  return (
    <ConfirmDialog
      open={open}
      onOpenChange={onOpenChange}
      title={`لغو سفارش ${faNum(order.number)}`}
      description={`${faMoney(order.part.subtotal)} به کیف پول خریدار برمی‌گردد و موجودی این کالاها به انبار شما.`}
      confirmLabel="لغو و بازگشت وجه"
      danger
      busy={m.isPending}
      error={m.error ? errText(m.error) : undefined}
      onConfirm={submit}
    >
      <Field label="دلیل لغو" required error={error}>
        {(p) => <Textarea {...p} rows={3} maxLength={300} value={reason} onChange={(e) => setReason(e.target.value)} />}
      </Field>
    </ConfirmDialog>
  );
}

function OrderCard({ o }: { o: SellerOrderDto }) {
  const qc = useQueryClient();
  const [dialog, setDialog] = useState<'ship' | 'cancel'>();
  const process = useMutation({ mutationFn: () => sellerProcess(o.id), onSuccess: () => qc.invalidateQueries({ queryKey: ['seller'] }) });
  const { status } = o.part;
  const open = status === 'paid' || status === 'processing';
  return (
    <li className={cn(card, 'p-5')}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-base font-extrabold text-ink">سفارش {faNum(o.number)}</h2>
          <p className="text-xs text-ink-2">پرداخت‌شده در {faDate(o.paidAt ?? o.createdAt)}</p>
        </div>
        <PartStatusBadge status={status} />
      </div>
      <div className="mt-4 grid gap-5 md:grid-cols-2">
        <div>
          <ul className="space-y-1.5 text-sm">
            {o.items.map((i) => (
              <li key={i.productId} className="flex justify-between gap-3">
                <span className="text-ink">{`${i.title} × ${faNum(i.qty)}`}</span>
                <span className="font-bold text-ink">{faMoney(i.lineTotal)}</span>
              </li>
            ))}
          </ul>
          <div className="mt-3 flex justify-between border-t border-line pt-2 text-sm">
            <span className="text-ink-2">جمع سهم شما</span>
            <span className="font-extrabold text-ink">{faMoney(o.part.subtotal)}</span>
          </div>
          {o.part.trackingCode && (
            <p className="mt-2 text-xs text-ink-2">
              کد رهگیری: <bdi className="font-bold text-ink">{faNum(o.part.trackingCode)}</bdi>
            </p>
          )}
          {o.part.cancelReason && <p className="mt-2 text-xs text-ink-2">دلیل لغو: {o.part.cancelReason}</p>}
          {o.part.payout !== undefined && o.part.payout !== null && (
            <p className="mt-2 text-xs font-semibold text-success">
              {faMoney(o.part.payout)} به کیف پول شما واریز شد (کارمزد {faNum(String(o.part.commissionPercent ?? 0))}٪).
            </p>
          )}
          {status === 'shipped' && <p className="mt-2 text-xs text-ink-2">در انتظار تأیید دریافت خریدار (حداکثر ۱۰ روز پس از ارسال).</p>}
        </div>
        <div>
          <h3 className="mb-2 text-sm font-bold text-ink">ارسال به</h3>
          <ShippingBlock order={o} />
        </div>
      </div>
      {open && (
        <div className="mt-4 flex flex-wrap gap-2">
          {status === 'paid' && (
            <Button size="sm" variant="outline" onClick={() => process.mutate()} disabled={process.isPending}>
              <PackageCheck data-icon="inline-start" aria-hidden="true" />
              شروع آماده‌سازی
            </Button>
          )}
          <Button size="sm" onClick={() => setDialog('ship')}>
            <Truck data-icon="inline-start" aria-hidden="true" />
            ثبت ارسال
          </Button>
          <Button size="sm" variant="ghost" className="text-danger hover:bg-danger-50 hover:text-danger" onClick={() => setDialog('cancel')}>
            لغو این سفارش
          </Button>
        </div>
      )}
      {process.error && <p className="mt-2 text-[13px] text-danger">{errText(process.error)}</p>}
      {dialog === 'ship' && <ShipDialog order={o} open onOpenChange={(v) => !v && setDialog(undefined)} />}
      {dialog === 'cancel' && <CancelDialog order={o} open onOpenChange={(v) => !v && setDialog(undefined)} />}
    </li>
  );
}

/** `/seller/orders` — orders containing this seller's items: only their items, their part and the address. */
export default function SellerOrdersPage() {
  const [status, setStatus] = useState('');
  const q = usePagedList(sellerKeys.orders(status), (page) => fetchSellerOrders((status || undefined) as OrderPartStatus | undefined, page));
  return (
    <div className="space-y-5">
      <PageTitle title="سفارش‌ها" subtitle="آماده‌سازی، ثبت کد رهگیری و لغو پیش از ارسال (مبلغ به خریدار برمی‌گردد)." />
      <FilterSelect
        label="وضعیت"
        value={status}
        onChange={setStatus}
        options={Object.values(OrderPartStatus).map((s) => ({ v: s, label: OrderPartStatusLabels[s] }))}
      />
      {q.isLoading ? (
        <Skeleton className="h-40 rounded-card" />
      ) : !q.data?.items.length ? (
        <EmptyState className="bg-white" icon={ReceiptText} title="سفارشی نیست" description="سفارش‌های پرداخت‌شدهٔ محصولات شما اینجا نمایش داده می‌شوند." />
      ) : (
        <ul className="space-y-4">
          {q.data.items.map((o) => (
            <OrderCard key={o.id} o={o} />
          ))}
        </ul>
      )}
      <LoadMore list={q} />
    </div>
  );
}
