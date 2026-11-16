import { OrderStatusLabels, type OrderStatus } from '@seko/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Ban, Check, CreditCard, Loader2, PackageCheck, PackageX, WalletCards } from 'lucide-react';
import { useState } from 'react';
import { Link, useParams } from 'react-router';
import { EmptyState } from '@/components/common/EmptyState';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { cancelOrder, commerceKeys, confirmPart, disputePart, fetchOrder, fetchWallet, payOrder, type OrderDto, type OrderItemDto, type OrderPartDto } from '@/features/commerce/api';
import { goToGateway } from '@/features/commerce/redirect';
import { card, ORDER_META, OrderStatusBadge, PartStatusBadge, SEKO_STORE } from '@/features/commerce/ui';
import { faDate, faMoney, faNum, faTime } from '@/lib/format';
import { nameOf, useCities, useProvinces } from '@/lib/queries';
import { cn } from '@/lib/utils';
import { WRAP } from './parts';
import { BackLink } from './ProductPage';

const FLOW: OrderStatus[] = ['pending_payment', 'paid', 'processing', 'shipped', 'delivered'];

/** Vertical status timeline; each step carries data-state done | current | todo. */
export function OrderTimeline({ order }: { order: OrderDto }) {
  const at = new Map(order.history.map((h) => [h.status, h.at]));
  const cancelled = order.status === 'cancelled';
  const reached = cancelled ? Math.max(...order.history.map((h) => FLOW.indexOf(h.status))) : FLOW.indexOf(order.status);
  const steps = cancelled ? FLOW.slice(0, reached + 1) : FLOW;
  return (
    <ol aria-label="مراحل سفارش" className="relative">
      {steps.map((s, i) => {
        const state = i < reached || (cancelled && i === reached) ? 'done' : i === reached ? 'current' : 'todo';
        const Icon = ORDER_META[s].icon;
        const when = at.get(s);
        return (
          <li key={s} data-state={state} className="relative flex gap-3 pb-5 last:pb-0">
            {i < steps.length - 1 + (cancelled ? 1 : 0) && (
              <span aria-hidden="true" className={cn('absolute top-9 bottom-0 start-[17px] w-0.5', state === 'done' ? 'bg-success' : 'bg-line')} />
            )}
            <span
              className={cn(
                'relative grid size-9 shrink-0 place-items-center rounded-full border-2',
                state === 'done' && 'border-success bg-success text-white',
                state === 'current' && 'border-primary bg-primary-50 text-primary',
                state === 'todo' && 'border-line bg-white text-ink-2/60',
              )}
            >
              {state === 'done' ? <Check className="size-4" aria-hidden="true" /> : <Icon className="size-4" aria-hidden="true" />}
            </span>
            <div className="pt-1.5">
              <p className={cn('text-sm font-bold', state === 'todo' ? 'text-ink-2/70' : 'text-ink')}>{OrderStatusLabels[s]}</p>
              {when && <p className="mt-0.5 text-xs text-ink-2">{`${faDate(when)} · ${faTime(when)}`}</p>}
            </div>
          </li>
        );
      })}
      {cancelled && (
        <li data-state="cancelled" className="relative flex gap-3">
          <span className="grid size-9 shrink-0 place-items-center rounded-full border-2 border-danger bg-danger-50 text-danger">
            <Ban className="size-4" aria-hidden="true" />
          </span>
          <div className="pt-1.5">
            <p className="text-sm font-bold text-danger">{OrderStatusLabels.cancelled}</p>
            {at.get('cancelled') && <p className="mt-0.5 text-xs text-ink-2">{faDate(at.get('cancelled')!)}</p>}
          </div>
        </li>
      )}
    </ol>
  );
}

export function ShippingBlock({ order }: { order: Pick<OrderDto, 'shipping'> }) {
  const provinces = useProvinces();
  const cities = useCities(order.shipping.provinceId);
  const place = [nameOf(provinces.data, order.shipping.provinceId), nameOf(cities.data, order.shipping.cityId)].filter(Boolean).join('، ');
  return (
    <dl className="space-y-2 text-sm">
      <div>
        <dt className="text-xs text-ink-2">گیرنده</dt>
        <dd className="font-semibold text-ink">
          {order.shipping.fullName} · <span dir="ltr">{faNum(order.shipping.mobile)}</span>
        </dd>
      </div>
      <div>
        <dt className="text-xs text-ink-2">نشانی</dt>
        <dd className="leading-7 text-ink">
          {place && `${place} — `}
          {order.shipping.address}
        </dd>
      </div>
      <div>
        <dt className="text-xs text-ink-2">کد پستی</dt>
        <dd className="text-ink">
          <bdi>{faNum(order.shipping.postalCode)}</bdi>
        </dd>
      </div>
    </dl>
  );
}

function PendingActions({ order }: { order: OrderDto }) {
  const qc = useQueryClient();
  const wallet = useQuery({ queryKey: commerceKeys.wallet, queryFn: fetchWallet });
  const [error, setError] = useState<string>();
  const refresh = () => {
    qc.invalidateQueries({ queryKey: commerceKeys.orders });
    qc.invalidateQueries({ queryKey: ['wallet'] });
  };
  const pay = useMutation({
    mutationFn: (w: 'wallet' | 'gateway') => payOrder(order.id, w),
    onSuccess: (r) => (r.redirectUrl ? goToGateway(r.redirectUrl) : refresh()),
    onError: (e) => setError((e as Error).message),
  });
  const cancel = useMutation({ mutationFn: () => cancelOrder(order.id), onSuccess: refresh, onError: (e) => setError((e as Error).message) });
  const enough = (wallet.data?.balance ?? 0) >= order.total;
  const busy = pay.isPending || cancel.isPending;
  return (
    <div className="mt-5 rounded-control bg-warning-50 p-4">
      <p className="text-sm font-bold text-warning">این سفارش هنوز پرداخت نشده است.</p>
      <div className="mt-3 flex flex-wrap gap-2">
        <Button onClick={() => pay.mutate('wallet')} disabled={busy || !enough}>
          <WalletCards data-icon="inline-start" aria-hidden="true" />
          پرداخت از کیف پول
        </Button>
        <Button variant="outline" onClick={() => pay.mutate('gateway')} disabled={busy}>
          <CreditCard data-icon="inline-start" aria-hidden="true" />
          پرداخت با درگاه
        </Button>
        <Button variant="ghost" className="text-danger hover:bg-danger-50 hover:text-danger" onClick={() => cancel.mutate()} disabled={busy}>
          {cancel.isPending ? <Loader2 className="animate-spin" aria-hidden="true" /> : <Ban data-icon="inline-start" aria-hidden="true" />}
          لغو سفارش
        </Button>
      </div>
      {wallet.data && !enough && <p className="mt-2 text-xs text-ink-2">موجودی کیف پول ({faMoney(wallet.data.balance)}) برای این سفارش کافی نیست.</p>}
      {error && (
        <p role="alert" className="mt-2 text-[13px] text-danger">
          {error}
        </p>
      )}
    </div>
  );
}

function ItemRow({ i }: { i: OrderItemDto }) {
  return (
    <li className="flex items-center justify-between gap-3 py-3">
      <div className="min-w-0">
        <div className="text-sm font-bold text-ink">{i.title}</div>
        <div className="text-xs text-ink-2">
          {faNum(i.qty)} × {faMoney(i.price)}
        </div>
      </div>
      <span className="shrink-0 text-sm font-extrabold text-ink">{faMoney(i.lineTotal)}</span>
    </li>
  );
}

/** One seller's shipment of the order: its items, status, tracking code and «دریافت کردم» once shipped. */
function PartSection({ order, part }: { order: OrderDto; part: OrderPartDto }) {
  const qc = useQueryClient();
  const name = part.store?.name ?? SEKO_STORE;
  const confirm = useMutation({
    mutationFn: () => confirmPart(order.id, part.key),
    onSuccess: (o) => {
      qc.setQueryData(commerceKeys.order(order.id), o);
      qc.invalidateQueries({ queryKey: commerceKeys.orders });
    },
  });
  const [reporting, setReporting] = useState(false);
  const [reason, setReason] = useState('');
  const dispute = useMutation({
    mutationFn: () => disputePart(order.id, part.key, reason),
    onSuccess: (o) => {
      qc.setQueryData(commerceKeys.order(order.id), o);
      setReporting(false);
    },
  });
  const items = order.items.filter((i) => (i.sellerId ?? null) === part.sellerId);
  return (
    <section aria-label={`مرسولهٔ ${name}`} className="rounded-control border border-line p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        {part.store ? (
          <Link to={`/shop/store/${encodeURIComponent(part.store.slug)}`} className="text-sm font-extrabold text-ink hover:text-primary">
            {name}
          </Link>
        ) : (
          <span className="text-sm font-extrabold text-ink">{name}</span>
        )}
        <PartStatusBadge status={part.status} />
      </div>
      <ul className="divide-y divide-line">
        {items.map((i) => (
          <ItemRow key={i.productId} i={i} />
        ))}
      </ul>
      {part.trackingCode && (
        <p className="text-xs text-ink-2">
          کد رهگیری: <bdi className="font-bold text-ink">{faNum(part.trackingCode)}</bdi>
        </p>
      )}
      {part.status === 'cancelled' && (
        <p className="mt-1 text-xs text-ink-2">
          {faMoney(part.subtotal)} به کیف پول شما برگشت.{part.cancelReason ? ` دلیل: ${part.cancelReason}` : ''}
        </p>
      )}
      {part.status === 'shipped' && (
        <div className="mt-3">
          <Button size="sm" onClick={() => confirm.mutate()} disabled={confirm.isPending}>
            {confirm.isPending ? <Loader2 className="animate-spin" aria-hidden="true" /> : <PackageCheck data-icon="inline-start" aria-hidden="true" />}
            دریافت کردم
          </Button>
          {!part.disputed && (
            <Button size="sm" variant="outline" className="ms-2" onClick={() => setReporting((v) => !v)}>
              گزارش مشکل
            </Button>
          )}
          {part.disputed ? (
            <p className="mt-1 text-xs text-ink-2">مشکل این مرسوله گزارش شد؛ پشتیبانی سِکو بررسی می‌کند و تا آن زمان مبلغی به فروشنده پرداخت نمی‌شود.</p>
          ) : (
            <p className="mt-1 text-xs text-ink-2">پس از دریافت مرسوله بزنید؛ اگر نزنید، ۱۰ روز پس از ارسال خودکار تحویل‌شده حساب می‌شود. اگر نرسیده یا مشکل دارد، «گزارش مشکل» را بزنید.</p>
          )}
          {reporting && (
            <div className="mt-2 space-y-2">
              <label htmlFor={`dispute-${part.key}`} className="block text-sm font-bold text-ink">مشکل چیست؟</label>
              <textarea
                id={`dispute-${part.key}`}
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                rows={3}
                maxLength={500}
                className="w-full rounded-control border border-line bg-white p-3 text-sm text-ink outline-none focus-visible:border-primary"
                placeholder="مثلاً بسته نرسیده یا کالا آسیب دیده است"
              />
              <Button size="sm" onClick={() => dispute.mutate()} disabled={dispute.isPending}>
                ثبت گزارش
              </Button>
              {dispute.error && (
                <p role="alert" className="text-[13px] text-danger">
                  {(dispute.error as Error).message}
                </p>
              )}
            </div>
          )}
          {confirm.error && (
            <p role="alert" className="mt-1 text-[13px] text-danger">
              {(confirm.error as Error).message}
            </p>
          )}
        </div>
      )}
    </section>
  );
}

/** /shop/orders/:id — order detail with timeline. */
export default function OrderPage() {
  const { id = '' } = useParams();
  const q = useQuery({ queryKey: commerceKeys.order(id), queryFn: () => fetchOrder(id) });
  const o = q.data;
  return (
    <div className={cn(WRAP, 'py-8 sm:py-12')}>
      <BackLink to="/shop/orders" label="سفارش‌های من" />
      {q.isLoading ? (
        <Skeleton className="h-64" />
      ) : !o ? (
        <EmptyState
          className="mt-4 bg-white"
          icon={PackageX}
          title="سفارش پیدا نشد"
          description={(q.error as Error | null)?.message}
          action={
            <Button asChild variant="outline">
              <Link to="/shop/orders">سفارش‌های من</Link>
            </Button>
          }
        />
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="text-[26px] leading-tight font-extrabold text-ink sm:text-h1">سفارش {faNum(o.number)}</h1>
            <OrderStatusBadge status={o.status} />
          </div>
          <p className="mt-1 text-sm text-ink-2">ثبت‌شده در {faDate(o.createdAt)}</p>
          {o.status === 'pending_payment' && <PendingActions order={o} />}
          <div className="mt-6 grid items-start gap-5 lg:grid-cols-[1.3fr_1fr]">
            <section aria-label="اقلام سفارش" className={cn(card, 'p-5 sm:p-6')}>
              <h2 className="text-lg font-extrabold text-ink">اقلام</h2>
              {o.parts?.length ? (
                <div className="mt-3 mb-3 space-y-3">
                  {o.parts.map((p) => (
                    <PartSection key={p.key} order={o} part={p} />
                  ))}
                </div>
              ) : (
                <ul className="mt-2 divide-y divide-line">
                  {o.items.map((i) => (
                    <ItemRow key={i.productId} i={i} />
                  ))}
                </ul>
              )}
              <div className="flex items-center justify-between border-t border-line pt-3">
                <span className="text-sm text-ink-2">جمع کل · {o.payWith === 'wallet' ? 'کیف پول' : 'درگاه بانکی'}</span>
                <span className="text-lg font-black text-ink">{faMoney(o.total)}</span>
              </div>
              <h2 className="mt-6 text-lg font-extrabold text-ink">ارسال</h2>
              <div className="mt-3">
                <ShippingBlock order={o} />
              </div>
            </section>
            <section aria-label="وضعیت سفارش" className={cn(card, 'p-5 sm:p-6')}>
              <h2 className="mb-4 text-lg font-extrabold text-ink">وضعیت سفارش</h2>
              <OrderTimeline order={o} />
            </section>
          </div>
        </>
      )}
    </div>
  );
}
