import { OrderPartStatusLabels, OrderStatus, OrderStatusLabels, type OrderPartStatus } from '@seko/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ChevronDown, PackageOpen, Pencil, Plus, ReceiptText, Store, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { EmptyState } from '@/components/common/EmptyState';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import {
  adminCommerceKeys,
  adminCreateProduct,
  adminDeleteProduct,
  adminFetchOrders,
  adminFetchProducts,
  adminFetchStores,
  adminSetOrderStatus,
  adminSetStoreActive,
  adminUpdateProduct,
  type AdminOrderDto,
  type AdminProductDto,
  type AdminStoreDto,
  type OrderPartDto,
} from '@/features/commerce/api';
import { ProductDialog } from '@/features/commerce/ProductDialog';
import { OrderStatusBadge, PartStatusBadge, SEKO_STORE } from '@/features/commerce/ui';
import { faDate, faInt, faMoney, faNum } from '@/lib/format';
import { cn } from '@/lib/utils';
import { OrderTimeline, ShippingBlock } from '@/pages/shop/OrderPage';
import { Switch } from './ImagesField';
import { StoreContract } from './StoreContract';
import { AdminCard, AdminSearch, ConfirmDialog, errText, FilterSelect, LoadMore, TabBar, tableCls, Thumb, usePagedList, useTab } from './parts';

/* ---------- products ---------- */

const useStores = () => useQuery({ queryKey: adminCommerceKeys.stores, queryFn: () => adminFetchStores() });


function Products() {
  const qc = useQueryClient();
  const [search, setSearch] = useState('');
  const [seller, setSeller] = useState('');
  const stores = useStores();
  const q = usePagedList(adminCommerceKeys.products(search, seller), (page) => adminFetchProducts(search || undefined, page, seller || undefined));
  const [editing, setEditing] = useState<AdminProductDto | 'new'>();
  const [deleting, setDeleting] = useState<AdminProductDto>();
  const refresh = () => qc.invalidateQueries({ queryKey: ['admin', 'shop', 'products'] });
  const toggle = useMutation({ mutationFn: (p: AdminProductDto) => adminUpdateProduct(p.id, { active: !p.active }), onSuccess: refresh });
  const del = useMutation({ mutationFn: (p: AdminProductDto) => adminDeleteProduct(p.id), onSuccess: () => (refresh(), setDeleting(undefined)) });

  return (
    <>
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap items-center gap-2">
          <AdminSearch label="جستجوی محصول" placeholder="نام محصول" value={search} onChange={setSearch} />
          <FilterSelect
            label="فروشنده"
            value={seller}
            onChange={setSeller}
            options={[{ v: 'seko', label: SEKO_STORE }, ...(stores.data?.items ?? []).map((s) => ({ v: s.ownerId, label: s.name }))]}
          />
        </div>
        <Button onClick={() => setEditing('new')}>
          <Plus aria-hidden="true" />
          محصول جدید
        </Button>
      </div>
      <AdminCard className="mt-4">
        {q.isLoading ? (
          <Skeleton className="m-4 h-24" />
        ) : !q.data?.items.length ? (
          <EmptyState className="m-4" icon={PackageOpen} title="هنوز محصولی ثبت نشده" description="با «محصول جدید» اولین محصول را اضافه کنید." />
        ) : (
          <table className={tableCls}>
            <thead className="bg-surface">
              <tr>
                <th>محصول</th>
                <th>فروشنده</th>
                <th>قیمت</th>
                <th>موجودی</th>
                <th>نمایش</th>
                <th>
                  <span className="sr-only">اقدام</span>
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {q.data.items.map((p) => (
                <tr key={p.id}>
                  <td className="max-md:w-full">
                    <div className="flex items-center gap-3">
                      <Thumb fileId={p.imageFileIds[0]} />
                      <div className="min-w-0">
                        <div className="font-bold text-ink">{p.title}</div>
                        <div className="text-xs text-ink-2">{p.category}</div>
                      </div>
                    </div>
                  </td>
                  <td className="text-ink-2">{p.seller?.name ?? SEKO_STORE}</td>
                  <td className="font-extrabold whitespace-nowrap text-ink">{faMoney(p.price)}</td>
                  <td className={cn('whitespace-nowrap', p.stock === 0 ? 'font-bold text-danger' : 'text-ink')}>{faInt(p.stock)} عدد</td>
                  <td>
                    <Switch checked={p.active} onChange={() => toggle.mutate(p)} label="نمایش در فروشگاه" disabled={toggle.isPending} />
                  </td>
                  <td className="max-md:ms-auto">
                    <div className="flex justify-end gap-1">
                      <Button size="icon-sm" variant="ghost" aria-label={`ویرایش ${p.title}`} onClick={() => setEditing(p)}>
                        <Pencil aria-hidden="true" />
                      </Button>
                      <Button size="icon-sm" variant="ghost" className="text-danger hover:bg-danger-50 hover:text-danger" aria-label={`حذف ${p.title}`} onClick={() => setDeleting(p)}>
                        <Trash2 aria-hidden="true" />
                      </Button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        <LoadMore list={q} />
      </AdminCard>
      {editing && (
        <ProductDialog
          key={editing === 'new' ? 'new' : editing.id}
          open
          product={editing === 'new' ? undefined : editing}
          onClose={() => setEditing(undefined)}
          create={adminCreateProduct}
          update={adminUpdateProduct}
          invalidate={[['admin', 'shop', 'products']]}
        />
      )}
      <ConfirmDialog
        open={!!deleting}
        onOpenChange={(o) => !o && setDeleting(undefined)}
        title="حذف محصول"
        description={deleting ? `«${deleting.title}» برای همیشه حذف می‌شود. برای پنهان‌کردن موقت، نمایش را خاموش کنید.` : undefined}
        confirmLabel="حذف محصول"
        danger
        busy={del.isPending}
        error={del.error ? errText(del.error) : undefined}
        onConfirm={() => deleting && del.mutate(deleting)}
      />
    </>
  );
}

/* ---------- orders ---------- */

/** Order-level moves for orders without parts (unpaid ones: cancel only). */
const NEXT: Record<OrderStatus, OrderStatus[]> = {
  pending_payment: ['cancelled'],
  paid: ['processing', 'cancelled'],
  processing: ['shipped', 'cancelled'],
  shipped: ['delivered'],
  delivered: [],
  cancelled: [],
};
/** Mirrors the part NEXT in apps/api/src/shop/orders.service.ts. */
const PART_NEXT: Record<OrderPartStatus, OrderPartStatus[]> = {
  paid: ['processing', 'shipped', 'cancelled'],
  processing: ['shipped', 'cancelled'],
  shipped: ['delivered'],
  delivered: [],
  cancelled: [],
};
/** Button text for moving a part to a status. */
const MOVE_LABEL: Record<OrderPartStatus, string> = { ...OrderPartStatusLabels, processing: OrderStatusLabels.processing };

/** One seller's (or SEKO's) part of a paid order, with the admin's moves for it (disputes included). */
function PartBlock({ o, part }: { o: AdminOrderDto; part: OrderPartDto }) {
  const qc = useQueryClient();
  const [cancelling, setCancelling] = useState(false);
  const name = part.store?.name ?? SEKO_STORE;
  const m = useMutation({
    mutationFn: (s: OrderPartStatus) => adminSetOrderStatus(o.id, s, part.sellerId ?? undefined),
    onSuccess: () => {
      setCancelling(false);
      qc.invalidateQueries({ queryKey: ['admin', 'shop', 'orders'] });
    },
  });
  const items = o.items.filter((i) => (i.sellerId ?? null) === part.sellerId);
  // A buyer dispute on a shipped part: the admin resolves it by delivering (seller paid) or cancelling (refund).
  const next = part.disputed && part.status === 'shipped' ? [...PART_NEXT.shipped, 'cancelled' as const] : PART_NEXT[part.status];
  return (
    <div role="group" aria-label={`بخش ${name}`} className="rounded-control border border-line bg-white p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-sm font-extrabold text-ink">{name}</span>
        <PartStatusBadge status={part.status} />
      </div>
      <ul className="mt-2 space-y-1 text-sm">
        {items.map((i) => (
          <li key={i.productId} className="flex justify-between gap-3">
            <span className="text-ink">
              {i.title} × {faNum(i.qty)}
            </span>
            <span className="font-bold text-ink">{faMoney(i.lineTotal)}</span>
          </li>
        ))}
      </ul>
      <div className="mt-2 space-y-1 text-xs text-ink-2">
        {part.trackingCode && (
          <p>
            کد رهگیری: <bdi className="font-bold text-ink">{faNum(part.trackingCode)}</bdi>
          </p>
        )}
        {part.cancelReason && <p>دلیل لغو: {part.cancelReason}</p>}
        {part.disputed && (
          <p className="rounded-control bg-danger/10 px-2 py-1.5 font-bold text-danger">
            اختلاف: خریدار مشکل گزارش کرده — {part.disputeReason}
          </p>
        )}
        {part.payout !== undefined && part.payout !== null && (
          <p>
            تسویه با فروشنده: {faMoney(part.payout)} (کارمزد {faNum(String(part.commissionPercent ?? 0))}٪)
          </p>
        )}
      </div>
      {next.length > 0 && (
        <div className="mt-3 flex flex-wrap gap-2">
          {next
            .filter((s) => s !== 'cancelled')
            .map((s) => (
              <Button key={s} size="sm" onClick={() => m.mutate(s)} disabled={m.isPending}>
                {MOVE_LABEL[s]}
              </Button>
            ))}
          {next.includes('cancelled') && (
            <Button size="sm" variant="outline" className="text-danger" onClick={() => setCancelling(true)} disabled={m.isPending}>
              لغو این بخش
            </Button>
          )}
        </div>
      )}
      {m.error && <p className="mt-2 text-[13px] text-danger">{errText(m.error)}</p>}
      <ConfirmDialog
        open={cancelling}
        onOpenChange={setCancelling}
        title={`لغو بخش ${name} از سفارش ${faNum(o.number)}`}
        description={`${faMoney(part.subtotal)} به کیف پول خریدار برمی‌گردد و موجودی این کالاها به انبار.`}
        confirmLabel="لغو این بخش"
        danger
        busy={m.isPending}
        onConfirm={() => m.mutate('cancelled')}
      />
    </div>
  );
}

function OrderRow({ o }: { o: AdminOrderDto }) {
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const m = useMutation({
    mutationFn: (s: OrderStatus) => adminSetOrderStatus(o.id, s),
    onSuccess: () => {
      setCancelling(false);
      qc.invalidateQueries({ queryKey: ['admin', 'shop', 'orders'] });
    },
  });
  const parts = o.parts ?? [];
  const next = parts.length ? [] : NEXT[o.status];
  return (
    <li>
      <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className="flex w-full items-center gap-3 px-4 py-3 text-start hover:bg-surface">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-sm font-extrabold text-ink">سفارش {faNum(o.number)}</span>
            <OrderStatusBadge status={o.status} />
          </div>
          <div className="mt-1 truncate text-xs text-ink-2">
            {o.user?.name ?? o.shipping.fullName} · {faDate(o.createdAt)}
          </div>
        </div>
        <span className="shrink-0 text-sm font-extrabold text-ink">{faMoney(o.total)}</span>
        <ChevronDown className={cn('size-4 shrink-0 text-ink-2 transition-transform', open && 'rotate-180')} aria-hidden="true" />
      </button>
      {open && (
        <div className="grid gap-5 border-t border-line bg-surface/50 p-4 md:grid-cols-[1.2fr_1fr]">
          <div>
            <ul className={cn('space-y-1.5 text-sm', parts.length > 0 && 'hidden')}>
              {o.items.map((i) => (
                <li key={i.productId} className="flex justify-between gap-3">
                  <span className="text-ink">
                    {i.title} × {faNum(i.qty)}
                  </span>
                  <span className="font-bold text-ink">{faMoney(i.lineTotal)}</span>
                </li>
              ))}
            </ul>
            {parts.length > 0 && (
              <div className="mt-4 space-y-3">
                {parts.map((p) => (
                  <PartBlock key={p.key} o={o} part={p} />
                ))}
              </div>
            )}
            <div className="mt-4">
              <ShippingBlock order={o} />
            </div>
            {next.length > 0 && (
              <div className="mt-5 flex flex-wrap gap-2">
                {next
                  .filter((s) => s !== 'cancelled')
                  .map((s) => (
                    <Button key={s} size="sm" onClick={() => m.mutate(s)} disabled={m.isPending}>
                      {OrderStatusLabels[s]}
                    </Button>
                  ))}
                {next.includes('cancelled') && (
                  <Button size="sm" variant="outline" className="text-danger" onClick={() => setCancelling(true)} disabled={m.isPending}>
                    لغو سفارش
                  </Button>
                )}
              </div>
            )}
            {m.error && <p className="mt-2 text-[13px] text-danger">{errText(m.error)}</p>}
          </div>
          <OrderTimeline order={o} />
        </div>
      )}
      <ConfirmDialog
        open={cancelling}
        onOpenChange={setCancelling}
        title={`لغو سفارش ${faNum(o.number)}`}
        description={o.status === 'pending_payment' ? 'موجودی کالاها به انبار برمی‌گردد.' : 'مبلغ پرداخت‌شده به کیف پول کاربر برمی‌گردد و موجودی کالاها به انبار.'}
        confirmLabel="لغو سفارش"
        danger
        busy={m.isPending}
        onConfirm={() => m.mutate('cancelled')}
      />
    </li>
  );
}

function Orders() {
  const [status, setStatus] = useState('');
  const q = usePagedList(adminCommerceKeys.orders(status), (page) => adminFetchOrders((status || undefined) as OrderStatus | undefined, page));
  return (
    <>
      <FilterSelect label="وضعیت" value={status} onChange={setStatus} options={Object.values(OrderStatus).map((s) => ({ v: s, label: OrderStatusLabels[s] }))} />
      <AdminCard className="mt-4">
        {q.isLoading ? (
          <Skeleton className="m-4 h-24" />
        ) : !q.data?.items.length ? (
          <EmptyState className="m-4" icon={ReceiptText} title="سفارشی نیست" />
        ) : (
          <ul className="divide-y divide-line">
            {q.data.items.map((o) => (
              <OrderRow key={o.id} o={o} />
            ))}
          </ul>
        )}
        <LoadMore list={q} />
      </AdminCard>
    </>
  );
}

/* ---------- stores ---------- */

function Stores() {
  const qc = useQueryClient();
  const [editing, setEditing] = useState<string>();
  const q = usePagedList(adminCommerceKeys.stores, (page) => adminFetchStores(page));
  const toggle = useMutation({
    mutationFn: (s: AdminStoreDto) => adminSetStoreActive(s.id, !s.active),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: adminCommerceKeys.stores });
      qc.invalidateQueries({ queryKey: ['shop'] });
    },
  });
  return (
    <AdminCard>
      {q.isLoading ? (
        <Skeleton className="m-4 h-24" />
      ) : !q.data?.items.length ? (
        <EmptyState className="m-4" icon={Store} title="هنوز فروشگاهی نیست" description="با تأیید درخواست «فروشنده»، فروشگاه او ساخته می‌شود." />
      ) : (
        <table className={tableCls}>
          <thead className="bg-surface">
            <tr>
              <th>فروشگاه</th>
              <th>فروشنده</th>
              <th>محصولات</th>
              <th>قرارداد</th>
              <th>فعال</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {q.data.items.map((s) => (
              <tr key={s.id}>
                <td className="max-md:w-full">
                  <div className="flex items-center gap-3">
                    <Thumb fileId={s.logoFileId} />
                    <div className="min-w-0">
                      <div className="font-bold text-ink">{s.name}</div>
                      <div className="text-xs text-ink-2">{s.cityName}</div>
                    </div>
                  </div>
                </td>
                <td className="text-ink">
                  <div>{s.owner?.name}</div>
                  {s.owner && (
                    <div className="text-xs text-ink-2" dir="ltr">
                      {faNum(s.owner.mobile)}
                    </div>
                  )}
                </td>
                <td className="whitespace-nowrap text-ink">{faInt(s.productCount)}</td>
                <td className="whitespace-nowrap">
                  <Button variant="outline" aria-expanded={editing === s.id} aria-label={`قرارداد ${s.name}`} onClick={() => setEditing(editing === s.id ? undefined : s.id)}>
                    {s.commissionPercent === null ? 'کارمزد عمومی' : `کارمزد ${faNum(String(s.commissionPercent))}٪`}
                  </Button>
                </td>
                <td>
                  <Switch checked={s.active} onChange={() => toggle.mutate(s)} label={`فعال بودن ${s.name}`} disabled={toggle.isPending} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {q.data?.items.filter((s) => s.id === editing).map((s) => <StoreContract key={s.id} store={s} onDone={() => setEditing(undefined)} />)}
      {toggle.error && <p className="px-4 pb-3 text-[13px] text-danger">{errText(toggle.error)}</p>}
      <LoadMore list={q} />
    </AdminCard>
  );
}

const TABS = ['products', 'orders', 'stores'] as const;

/** /admin/shop — products CRUD and order management (Jp.txt «Shop Management»). */
export default function ShopAdminPage() {
  const [tab, setTab] = useTab(TABS, 'products');
  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-[26px] leading-tight font-extrabold text-ink sm:text-h1">فروشگاه</h1>
        <p className="mt-1 text-sm text-ink-2">محصولات، موجودی، سفارش‌ها و فروشگاه‌های فروشندگان.</p>
      </div>
      <TabBar
        label="بخش‌ها"
        value={tab}
        onChange={setTab}
        tabs={[
          { v: 'products', label: 'محصولات' },
          { v: 'orders', label: 'سفارش‌ها' },
          { v: 'stores', label: 'فروشگاه‌ها' },
        ]}
      />
      {tab === 'products' ? <Products /> : tab === 'orders' ? <Orders /> : <Stores />}
    </div>
  );
}
