import { normalizeMobile, normalizePersianText, toAsciiDigits } from '@seko/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CreditCard, Loader2, ShoppingBag, Trash2, WalletCards } from 'lucide-react';
import { useState, type FormEvent, type ReactNode } from 'react';
import { Link, useNavigate } from 'react-router';
import { Field } from '@/components/auth/fields';
import { EmptyState } from '@/components/common/EmptyState';
import { SearchableSelect } from '@/components/common/SearchableSelect';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { storeRef } from '@/features/commerce/ref';
import { commerceKeys, createOrder, fetchWallet, type PayWith, type ShippingDto } from '@/features/commerce/api';
import { cart, useCart } from '@/features/commerce/cart';
import { goToGateway } from '@/features/commerce/redirect';
import { card, StoredImage } from '@/features/commerce/ui';
import { displayName, useAuth } from '@/lib/auth';
import { faMoney, faNum } from '@/lib/format';
import { useCities, useProvinces } from '@/lib/queries';
import { cn } from '@/lib/utils';
import { QtyStepper, ShopBar, WRAP } from './parts';
import { BackLink } from './ProductPage';

type Errors = Partial<Record<keyof ShippingDto | 'form', string>>;

export function validateShipping(s: ShippingDto): { value?: ShippingDto; errors: Errors } {
  const errors: Errors = {};
  const fullName = normalizePersianText(s.fullName).trim();
  if (fullName.length < 3) errors.fullName = 'نام گیرنده را وارد کنید.';
  const mobile = normalizeMobile(s.mobile);
  if (!mobile) errors.mobile = 'شماره موبایل باید ۱۱ رقم باشد و با ۰۹ شروع شود.';
  if (!s.provinceId) errors.provinceId = 'استان را انتخاب کنید.';
  if (!s.cityId) errors.cityId = 'شهر را انتخاب کنید.';
  const address = normalizePersianText(s.address).trim();
  if (address.length < 10) errors.address = 'نشانی را کامل بنویسید (حداقل ۱۰ حرف).';
  const postalCode = toAsciiDigits(s.postalCode).replace(/[\s-]/g, '');
  if (!/^\d{10}$/.test(postalCode)) errors.postalCode = 'کد پستی ۱۰ رقم است.';
  if (Object.keys(errors).length) return { errors };
  return { errors, value: { fullName, mobile: mobile!, provinceId: s.provinceId, cityId: s.cityId, address, postalCode } };
}

export function PayOption({ value, checked, onSelect, disabled, icon: Icon, title, hint }: {
  value: PayWith;
  checked: boolean;
  onSelect: (v: PayWith) => void;
  disabled?: boolean;
  icon: typeof WalletCards;
  title: string;
  hint: ReactNode;
}) {
  return (
    <label className={cn('flex cursor-pointer items-start gap-3 rounded-control border p-3.5', checked ? 'border-primary bg-primary-50' : 'border-line bg-white', disabled && 'cursor-not-allowed opacity-60')}>
      <input type="radio" name="payWith" value={value} checked={checked} disabled={disabled} onChange={() => onSelect(value)} className="mt-1 accent-primary" aria-label={title} />
      <Icon className="mt-0.5 size-5 shrink-0 text-primary" aria-hidden="true" />
      <span className="min-w-0">
        <span className="block text-sm font-bold text-ink">{title}</span>
        <span className="mt-0.5 block text-xs text-ink-2">{hint}</span>
      </span>
    </label>
  );
}

function Checkout({ total }: { total: number }) {
  const { user } = useAuth();
  const qc = useQueryClient();
  const navigate = useNavigate();
  const { items } = useCart();
  const wallet = useQuery({ queryKey: commerceKeys.wallet, queryFn: fetchWallet });
  const provinces = useProvinces();
  const [s, setS] = useState<ShippingDto>({
    fullName: user ? displayName(user) : '',
    mobile: user?.mobile ?? '',
    provinceId: '',
    cityId: '',
    address: '',
    postalCode: '',
  });
  const cities = useCities(s.provinceId || undefined);
  const [chosen, setChosen] = useState<PayWith>();
  const [errors, setErrors] = useState<Errors>({});
  const enough = (wallet.data?.balance ?? 0) >= total;
  const payWith: PayWith = chosen ?? (wallet.data && enough ? 'wallet' : 'gateway');

  const order = useMutation({
    mutationFn: createOrder,
    onSuccess: (r) => {
      cart.clear();
      qc.invalidateQueries({ queryKey: ['wallet'] });
      qc.invalidateQueries({ queryKey: commerceKeys.orders });
      if (r.redirectUrl) goToGateway(r.redirectUrl);
      else navigate(`/shop/orders/${r.order.id}`);
    },
    onError: (e) => {
      setErrors({ form: (e as Error).message });
      qc.invalidateQueries({ queryKey: ['wallet'] });
    },
  });

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const { value, errors } = validateShipping(s);
    setErrors(errors);
    if (!value) return;
    order.mutate({ items: items.map((l) => ({ productId: l.productId, qty: l.qty })), payWith, shipping: value, ...(storeRef() ? { ref: storeRef() } : {}) });
  };
  const set = (patch: Partial<ShippingDto>) => setS((cur) => ({ ...cur, ...patch }));
  const opts = (l?: { id: string; name: string }[]) => (l ?? []).map((i) => ({ value: i.id, label: i.name }));

  return (
    <form aria-label="اطلاعات ارسال و پرداخت" onSubmit={submit} noValidate className={cn(card, 'p-5 sm:p-6')}>
      <h2 className="text-lg font-extrabold text-ink">اطلاعات ارسال</h2>
      <div className="mt-4 grid gap-4 sm:grid-cols-2">
        <Field label="نام و نام خانوادگی گیرنده" required error={errors.fullName}>
          {(p) => <Input {...p} className="h-12" maxLength={80} value={s.fullName} onChange={(e) => set({ fullName: e.target.value })} />}
        </Field>
        <Field label="موبایل گیرنده" required error={errors.mobile}>
          {(p) => <Input {...p} className="h-12 text-end" dir="ltr" type="tel" inputMode="tel" maxLength={14} value={faNum(s.mobile)} onChange={(e) => set({ mobile: e.target.value })} />}
        </Field>
        <Field label="استان" required error={errors.provinceId}>
          {(p) => (
            <SearchableSelect
              id={p.id}
              label="استان"
              invalid={!!errors.provinceId}
              required
              options={opts(provinces.data)}
              value={s.provinceId || undefined}
              onChange={(v) => v !== s.provinceId && set({ provinceId: v, cityId: '' })}
              placeholder="انتخاب استان"
              searchPlaceholder="جستجوی استان"
            />
          )}
        </Field>
        <Field label="شهر" required error={errors.cityId}>
          {(p) => (
            <SearchableSelect
              id={p.id}
              label="شهر"
              invalid={!!errors.cityId}
              required
              disabled={!s.provinceId}
              options={opts(cities.data)}
              value={s.cityId || undefined}
              onChange={(v) => set({ cityId: v })}
              placeholder={s.provinceId ? 'انتخاب شهر' : 'اول استان را انتخاب کنید'}
              searchPlaceholder="جستجوی شهر"
            />
          )}
        </Field>
        <Field label="نشانی کامل" required error={errors.address} className="sm:col-span-2">
          {(p) => <Textarea {...p} rows={3} maxLength={300} value={s.address} onChange={(e) => set({ address: e.target.value })} />}
        </Field>
        <Field label="کد پستی" required error={errors.postalCode}>
          {(p) => <Input {...p} className="h-12 text-end" dir="ltr" inputMode="numeric" maxLength={12} value={faNum(s.postalCode)} onChange={(e) => set({ postalCode: e.target.value })} />}
        </Field>
      </div>

      <h2 className="mt-7 text-lg font-extrabold text-ink">روش پرداخت</h2>
      <div role="radiogroup" aria-label="روش پرداخت" className="mt-3 grid gap-2 sm:grid-cols-2">
        <PayOption
          value="wallet"
          checked={payWith === 'wallet'}
          onSelect={setChosen}
          disabled={!enough}
          icon={WalletCards}
          title="کیف پول سِکو"
          hint={wallet.data ? `موجودی: ${faMoney(wallet.data.balance)}${enough ? '' : ' — کافی نیست'}` : 'در حال دریافت موجودی…'}
        />
        <PayOption value="gateway" checked={payWith === 'gateway'} onSelect={setChosen} icon={CreditCard} title="درگاه بانکی" hint="پرداخت آنلاین با همهٔ کارت‌های شتاب" />
      </div>
      {errors.form && (
        <p role="alert" className="mt-4 rounded-control bg-danger-50 px-3 py-2 text-[13px] font-semibold text-danger">
          {errors.form}
        </p>
      )}
      <Button type="submit" size="lg" className="mt-6 w-full" disabled={order.isPending} aria-busy={order.isPending || undefined}>
        {order.isPending && <Loader2 className="animate-spin" aria-hidden="true" />}
        ثبت سفارش و پرداخت {faMoney(total)}
      </Button>
    </form>
  );
}

/** /shop/cart — cart lines + checkout (Jp.txt «clear purchase process»). */
export default function CartPage() {
  const { items, total } = useCart();
  const { status } = useAuth();

  return (
    <div className={cn(WRAP, 'py-8 sm:py-12')}>
      <ShopBar title="سبد خرید" back={<BackLink to="/shop" label="ادامهٔ خرید" />} />
      {items.length === 0 ? (
        <EmptyState
          className="mt-8 bg-white"
          icon={ShoppingBag}
          title="سبد خرید خالی است"
          description="محصولات موردنظر را از فروشگاه به سبد اضافه کنید."
          action={
            <Button asChild>
              <Link to="/shop">رفتن به فروشگاه</Link>
            </Button>
          }
        />
      ) : (
        <div className="mt-6 grid items-start gap-5 lg:grid-cols-[1fr_1.2fr]">
          <section aria-label="کالاهای سبد" className={cn(card, 'p-5 sm:p-6 lg:order-2')}>
            <ul className="divide-y divide-line">
              {items.map((l) => (
                <li key={l.productId} className="flex gap-3 py-3.5 first:pt-0">
                  <StoredImage fileId={l.imageFileId} seed={l.category + l.slug} alt="" className="size-20 shrink-0 rounded-control" />
                  <div className="min-w-0 flex-1">
                    <Link to={`/shop/${encodeURIComponent(l.slug)}`} className="text-sm leading-6 font-bold text-ink hover:text-primary">
                      {l.title}
                    </Link>
                    <div className="mt-1 text-[13px] text-ink-2">{faMoney(l.price)}</div>
                    <div className="mt-2 flex items-center justify-between gap-2">
                      <QtyStepper value={l.qty} onChange={(n) => cart.setQty(l.productId, n)} />
                      <Button type="button" variant="ghost" size="icon-sm" aria-label={`حذف ${l.title}`} onClick={() => cart.remove(l.productId)} className="text-danger hover:bg-danger-50">
                        <Trash2 aria-hidden="true" />
                      </Button>
                    </div>
                  </div>
                </li>
              ))}
            </ul>
            <div className="mt-2 flex items-center justify-between border-t border-line pt-4">
              <span className="text-sm text-ink-2">جمع کل (ارسال رایگان)</span>
              <span data-testid="cart-total" className="text-lg font-black text-ink">
                {faMoney(total)}
              </span>
            </div>
          </section>
          <div className="lg:order-1">
            {status === 'authenticated' ? (
              <Checkout total={total} />
            ) : (
              <div className={cn(card, 'p-6 text-center')}>
                <h2 className="text-lg font-extrabold text-ink">برای ثبت سفارش وارد شوید</h2>
                <p className="mt-2 text-sm text-ink-2">سبد خرید شما نگه داشته می‌شود.</p>
                <Button asChild className="mt-4">
                  <Link to={`/login?next=${encodeURIComponent('/shop/cart')}`}>ورود و ادامهٔ خرید</Link>
                </Button>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
