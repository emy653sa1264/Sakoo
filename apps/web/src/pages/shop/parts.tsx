import { Minus, Plus, ReceiptText, ShoppingBag } from 'lucide-react';
import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { Button } from '@/components/ui/button';
import type { ProductDto } from '@/features/commerce/api';
import { cart, MAX_QTY, useCart } from '@/features/commerce/cart';
import { SEKO_STORE, StoredImage } from '@/features/commerce/ui';
import { useAuth } from '@/lib/auth';
import { faMoney, faNum } from '@/lib/format';
import { cn } from '@/lib/utils';

export const WRAP = 'mx-auto w-full max-w-[1200px] px-4 sm:px-6';

/** Shop sub-header: title + cart / orders links. */
export function ShopBar({ title, subtitle, back }: { title: string; subtitle?: string; back?: ReactNode }) {
  const { count } = useCart();
  const { status } = useAuth();
  return (
    <div className="flex flex-wrap items-end justify-between gap-3">
      <div className="min-w-0">
        {back}
        <h1 className="text-[26px] leading-tight font-extrabold text-ink sm:text-h1">{title}</h1>
        {subtitle && <p className="mt-1 text-sm text-ink-2">{subtitle}</p>}
      </div>
      <div className="flex gap-2">
        {status === 'authenticated' && (
          <Button asChild variant="outline" size="sm" className="h-10">
            <Link to="/shop/orders">
              <ReceiptText data-icon="inline-start" aria-hidden="true" />
              سفارش‌های من
            </Link>
          </Button>
        )}
        <Button asChild variant="outline" size="sm" className="h-10">
          <Link to="/shop/cart" aria-label={`سبد خرید: ${faNum(count)} کالا`}>
            <ShoppingBag data-icon="inline-start" aria-hidden="true" />
            سبد خرید
            <span className={cn('grid min-w-5 place-items-center rounded-pill px-1.5 text-[11px] font-bold', count ? 'bg-primary text-white' : 'bg-surface text-ink-2')}>
              {faNum(count)}
            </span>
          </Link>
        </Button>
      </div>
    </div>
  );
}

/** Product card — board 02 «فروشگاه سکو» row. */
export function ProductCard({ p }: { p: ProductDto }) {
  return (
    <article className="flex h-full flex-col">
      <Link to={`/shop/${encodeURIComponent(p.slug)}`} className="group block">
        <StoredImage fileId={p.imageFileIds[0]} seed={p.category + p.slug} alt={p.title} className="aspect-[1.6] rounded-[20px]">
          <span
            className={cn(
              'absolute top-3 end-3 rounded-pill px-2 py-0.5 text-[11px] font-bold',
              p.inStock ? 'bg-success-50 text-success' : 'bg-danger-50 text-danger',
            )}
          >
            {p.inStock ? 'موجود' : 'ناموجود'}
          </span>
        </StoredImage>
        <span className="mt-2 block text-xs text-ink-2">{p.category}</span>
        <h3 className="mt-1 text-sm leading-6 font-bold text-ink group-hover:text-primary">{p.title}</h3>
      </Link>
      <SellerLine seller={p.seller} className="mt-1" />
      <div className="mt-auto flex flex-wrap items-center justify-between gap-2 pt-3">
        <span className="text-sm font-extrabold whitespace-nowrap text-ink sm:text-base">{faMoney(p.price)}</span>
        <Button variant="outline" size="sm" className="h-9 px-3" disabled={!p.inStock} onClick={() => cart.add(p)} aria-label={`افزودن ${p.title} به سبد`}>
          <Plus data-icon="inline-start" aria-hidden="true" />
          سبد
        </Button>
      </div>
    </article>
  );
}

/** «فروشنده: <store>» linking to the store page; SEKO's own products say «فروشگاه سِکو». */
export function SellerLine({ seller, className }: { seller?: ProductDto['seller']; className?: string }) {
  if (!seller) return <span className={cn('block text-xs text-ink-2', className)}>{SEKO_STORE}</span>;
  return (
    <Link to={`/shop/store/${encodeURIComponent(seller.slug)}`} className={cn('block w-fit text-xs font-semibold text-primary hover:underline', className)}>
      فروشنده: {seller.name}
    </Link>
  );
}

export function QtyStepper({ value, onChange, min = 1 }: { value: number; onChange: (n: number) => void; min?: number }) {
  return (
    <div className="inline-flex h-10 items-center rounded-control border border-line bg-white">
      <button type="button" aria-label="افزایش تعداد" disabled={value >= MAX_QTY} onClick={() => onChange(value + 1)} className="grid size-10 place-items-center text-ink disabled:opacity-40">
        <Plus className="size-4" aria-hidden="true" />
      </button>
      <span aria-live="polite" className="min-w-8 text-center text-sm font-bold text-ink">
        {faNum(value)}
      </span>
      <button type="button" aria-label="کاهش تعداد" disabled={value <= min} onClick={() => onChange(value - 1)} className="grid size-10 place-items-center text-ink disabled:opacity-40">
        <Minus className="size-4" aria-hidden="true" />
      </button>
    </div>
  );
}
