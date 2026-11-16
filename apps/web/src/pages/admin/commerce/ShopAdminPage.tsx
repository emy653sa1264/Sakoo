import { normalizePersianText, OrderStatus, OrderStatusLabels, slugSchema } from '@seko/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { ChevronDown, Loader2, PackageOpen, Pencil, Plus, ReceiptText, Trash2 } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { Field } from '@/components/auth/fields';
import { EmptyState } from '@/components/common/EmptyState';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { Textarea } from '@/components/ui/textarea';
import {
  adminCommerceKeys,
  adminCreateProduct,
  adminDeleteProduct,
  adminFetchOrders,
  adminFetchProducts,
  adminSetOrderStatus,
  adminUpdateProduct,
  type AdminOrderDto,
  type AdminProductDto,
  type ProductInput,
} from '@/features/commerce/api';
import { parseToman } from '@/features/commerce/money';
import { MoneyInput } from '@/features/commerce/MoneyInput';
import { OrderStatusBadge } from '@/features/commerce/ui';
import { faDate, faInt, faMoney, faNum } from '@/lib/format';
import { cn } from '@/lib/utils';
import { OrderTimeline, ShippingBlock } from '@/pages/shop/OrderPage';
import { ImagesField, Switch } from './ImagesField';
import { AdminCard, AdminSearch, ConfirmDialog, errText, FilterSelect, LoadMore, TabBar, tableCls, Thumb, usePagedList, useTab } from './parts';

/* ---------- product form ---------- */

interface Draft {
  title: string;
  slug: string;
  category: string;
  price: number | null;
  stock: string;
  description: string;
  active: boolean;
  imageFileIds: string[];
}
const EMPTY: Draft = { title: '', slug: '', category: '', price: null, stock: '', description: '', active: true, imageFileIds: [] };
const toDraft = (p: AdminProductDto): Draft => ({ ...p, price: p.price, stock: String(p.stock) });

type Errors = Partial<Record<keyof Draft | 'form', string>>;

function toInput(d: Draft): { value?: ProductInput; errors: Errors } {
  const errors: Errors = {};
  const title = normalizePersianText(d.title).trim();
  if (title.length < 2) errors.title = 'عنوان حداقل ۲ حرف است.';
  const slug = slugSchema.safeParse(d.slug.trim());
  if (!slug.success) errors.slug = 'نامک فقط شامل حروف، اعداد و خط تیره است.';
  const category = normalizePersianText(d.category).trim();
  if (!category) errors.category = 'دسته را وارد کنید.';
  if (!d.price) errors.price = 'قیمت را وارد کنید.';
  const stock = parseToman(d.stock);
  if (stock === null) errors.stock = 'موجودی را به عدد وارد کنید.';
  if (Object.keys(errors).length) return { errors };
  return {
    errors,
    value: { title, slug: slug.data!, description: d.description.trim(), price: d.price!, category, imageFileIds: d.imageFileIds, stock: stock!, active: d.active },
  };
}

/** Fields that differ from the saved product (PATCH body). */
function diff(input: ProductInput, p: AdminProductDto): Partial<ProductInput> {
  const out: Partial<ProductInput> = {};
  for (const k of Object.keys(input) as (keyof ProductInput)[]) {
    if (JSON.stringify(input[k]) !== JSON.stringify(p[k])) (out as Record<string, unknown>)[k] = input[k];
  }
  return out;
}

function ProductDialog({ product, open, onClose }: { product?: AdminProductDto; open: boolean; onClose: () => void }) {
  const qc = useQueryClient();
  const [d, setD] = useState<Draft>(product ? toDraft(product) : EMPTY);
  const [errors, setErrors] = useState<Errors>({});
  const save = useMutation({
    mutationFn: (input: ProductInput) => (product ? adminUpdateProduct(product.id, diff(input, product)) : adminCreateProduct(input)),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['admin', 'shop', 'products'] });
      qc.invalidateQueries({ queryKey: ['shop'] });
      onClose();
    },
    onError: (e) => setErrors({ form: errText(e) }),
  });
  const set = (p: Partial<Draft>) => setD((cur) => ({ ...cur, ...p }));
  const submit = (e: FormEvent) => {
    e.preventDefault();
    const { value, errors } = toInput(d);
    setErrors(errors);
    if (value) save.mutate(value);
  };
  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle className="text-lg font-extrabold text-ink">{product ? 'ویرایش محصول' : 'محصول جدید'}</DialogTitle>
          <DialogDescription className="text-ink-2">قیمت به تومان؛ اعداد فارسی یا انگلیسی پذیرفته می‌شوند.</DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} noValidate className="grid gap-4 sm:grid-cols-2">
          <Field label="عنوان" required error={errors.title} className="sm:col-span-2">
            {(p) => <Input {...p} className="h-11" maxLength={120} value={d.title} onChange={(e) => set({ title: e.target.value })} />}
          </Field>
          <Field label="نامک (آدرس)" required error={errors.slug} hint="مثال: black-belt">
            {(p) => <Input {...p} className="h-11 text-end" dir="ltr" maxLength={120} value={d.slug} onChange={(e) => set({ slug: e.target.value })} />}
          </Field>
          <Field label="دسته" required error={errors.category}>
            {(p) => <Input {...p} className="h-11" maxLength={40} value={d.category} onChange={(e) => set({ category: e.target.value })} />}
          </Field>
          <Field label="قیمت" required error={errors.price}>
            {(p) => <MoneyInput {...p} className="h-11" value={d.price} onChange={(n) => set({ price: n })} />}
          </Field>
          <Field label="موجودی انبار" required error={errors.stock}>
            {(p) => <Input {...p} className="h-11 text-end" dir="ltr" inputMode="numeric" maxLength={9} value={faNum(d.stock)} onChange={(e) => set({ stock: e.target.value })} />}
          </Field>
          <Field label="توضیحات" optional className="sm:col-span-2">
            {(p) => <Textarea {...p} rows={4} maxLength={5000} value={d.description} onChange={(e) => set({ description: e.target.value })} />}
          </Field>
          <div className="space-y-2 sm:col-span-2">
            <span className="block text-sm font-bold text-ink">تصاویر <span className="ms-1 text-xs font-normal text-ink-2">(اختیاری)</span></span>
            <ImagesField value={d.imageFileIds} onChange={(ids) => set({ imageFileIds: ids })} />
          </div>
          <div className="flex items-center gap-3 sm:col-span-2">
            <Switch checked={d.active} onChange={(v) => set({ active: v })} label="نمایش در فروشگاه" />
            <span className="text-sm text-ink">نمایش در فروشگاه</span>
          </div>
          {errors.form && (
            <p role="alert" className="text-[13px] text-danger sm:col-span-2">
              {errors.form}
            </p>
          )}
          <div className="flex justify-end gap-2 sm:col-span-2">
            <Button type="button" variant="outline" onClick={onClose}>
              انصراف
            </Button>
            <Button type="submit" disabled={save.isPending}>
              {save.isPending && <Loader2 className="animate-spin" aria-hidden="true" />}
              ذخیرهٔ محصول
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function Products() {
  const qc = useQueryClient();
  const [search, setSearch] = useState('');
  const q = usePagedList(adminCommerceKeys.products(search), (page) => adminFetchProducts(search || undefined, page));
  const [editing, setEditing] = useState<AdminProductDto | 'new'>();
  const [deleting, setDeleting] = useState<AdminProductDto>();
  const refresh = () => qc.invalidateQueries({ queryKey: ['admin', 'shop', 'products'] });
  const toggle = useMutation({ mutationFn: (p: AdminProductDto) => adminUpdateProduct(p.id, { active: !p.active }), onSuccess: refresh });
  const del = useMutation({ mutationFn: (p: AdminProductDto) => adminDeleteProduct(p.id), onSuccess: () => (refresh(), setDeleting(undefined)) });

  return (
    <>
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <AdminSearch label="جستجوی محصول" placeholder="نام محصول" value={search} onChange={setSearch} />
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
      {editing && <ProductDialog key={editing === 'new' ? 'new' : editing.id} open product={editing === 'new' ? undefined : editing} onClose={() => setEditing(undefined)} />}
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

/** Mirrors NEXT in apps/api/src/shop/orders.service.ts. */
const NEXT: Record<OrderStatus, OrderStatus[]> = {
  pending_payment: ['cancelled'],
  paid: ['processing', 'cancelled'],
  processing: ['shipped', 'cancelled'],
  shipped: ['delivered'],
  delivered: [],
  cancelled: [],
};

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
  const next = NEXT[o.status];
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
            <ul className="space-y-1.5 text-sm">
              {o.items.map((i) => (
                <li key={i.productId} className="flex justify-between gap-3">
                  <span className="text-ink">
                    {i.title} × {faNum(i.qty)}
                  </span>
                  <span className="font-bold text-ink">{faMoney(i.lineTotal)}</span>
                </li>
              ))}
            </ul>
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

const TABS = ['products', 'orders'] as const;

/** /admin/shop — products CRUD and order management (Jp.txt «Shop Management»). */
export default function ShopAdminPage() {
  const [tab, setTab] = useTab(TABS, 'products');
  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-[26px] leading-tight font-extrabold text-ink sm:text-h1">فروشگاه</h1>
        <p className="mt-1 text-sm text-ink-2">محصولات، موجودی و پیگیری سفارش‌ها.</p>
      </div>
      <TabBar
        label="بخش‌ها"
        value={tab}
        onChange={setTab}
        tabs={[
          { v: 'products', label: 'محصولات' },
          { v: 'orders', label: 'سفارش‌ها' },
        ]}
      />
      {tab === 'products' ? <Products /> : <Orders />}
    </div>
  );
}
