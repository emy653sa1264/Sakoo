import { useQuery } from '@tanstack/react-query';
import { ChevronRight, PackageX, ShoppingBag, Truck } from 'lucide-react';
import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { EmptyState } from '@/components/common/EmptyState';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { commerceKeys, fetchProduct } from '@/features/commerce/api';
import { cart } from '@/features/commerce/cart';
import { CoachStoreLink } from '@/features/commerce/CoachStoreLink';
import { StoredImage } from '@/features/commerce/ui';
import { faMoney } from '@/lib/format';
import { cn } from '@/lib/utils';
import { QtyStepper, SellerLine, WRAP } from './parts';

export const BackLink = ({ to, label }: { to: string; label: string }) => (
  <Link to={to} className="mb-2 flex w-fit items-center gap-1 text-[13px] font-semibold text-ink-2 hover:text-primary">
    <ChevronRight className="size-4" aria-hidden="true" />
    {label}
  </Link>
);

/** /shop/:slug — product detail. */
export default function ProductPage() {
  const { slug = '' } = useParams();
  const navigate = useNavigate();
  const q = useQuery({ queryKey: commerceKeys.product(slug), queryFn: () => fetchProduct(slug) });
  const [qty, setQty] = useState(1);
  const [img, setImg] = useState(0);
  const [added, setAdded] = useState(false);
  const p = q.data;

  return (
    <div className={cn(WRAP, 'py-8 sm:py-12')}>
      <BackLink to="/shop" label="فروشگاه" />
      {q.isLoading ? (
        <div className="grid gap-8 md:grid-cols-2">
          <Skeleton className="aspect-square rounded-card" />
          <Skeleton className="h-40" />
        </div>
      ) : !p ? (
        <EmptyState
          className="mt-4 bg-white"
          icon={PackageX}
          title="این محصول پیدا نشد"
          description={(q.error as Error | null)?.message}
          action={
            <Button asChild variant="outline">
              <Link to="/shop">بازگشت به فروشگاه</Link>
            </Button>
          }
        />
      ) : (
        <div className="grid gap-8 md:grid-cols-[1.1fr_1fr] md:gap-12">
          <div>
            <StoredImage fileId={p.imageFileIds[img]} seed={p.category + p.slug} alt={p.title} className="aspect-square rounded-[24px]" />
            {p.imageFileIds.length > 1 && (
              <div className="mt-3 flex gap-2">
                {p.imageFileIds.map((id, i) => (
                  <button key={id} type="button" aria-label={`تصویر ${i + 1}`} aria-pressed={i === img} onClick={() => setImg(i)} className={cn('w-16 overflow-hidden rounded-control border-2', i === img ? 'border-primary' : 'border-transparent')}>
                    <StoredImage fileId={id} seed={p.slug + i} alt="" className="aspect-square" />
                  </button>
                ))}
              </div>
            )}
          </div>
          <div>
            <span className="inline-flex rounded-pill bg-primary-50 px-3 py-1 text-xs font-bold text-primary">{p.category}</span>
            <h1 className="mt-3 text-[26px] leading-tight font-extrabold text-ink sm:text-h1">{p.title}</h1>
            <SellerLine seller={p.seller} className="mt-2 text-sm" />
            <div className="mt-4 text-2xl font-black text-ink">{faMoney(p.price)}</div>
            <p className={cn('mt-2 text-sm font-semibold', p.inStock ? 'text-success' : 'text-danger')}>{p.inStock ? 'موجود در انبار' : 'فعلاً ناموجود'}</p>
            {p.description && <p className="mt-5 text-body whitespace-pre-line text-ink-2">{p.description}</p>}
            <div className="mt-6 flex flex-wrap items-center gap-3">
              <QtyStepper value={qty} onChange={setQty} />
              <Button
                className="flex-1 sm:flex-none"
                disabled={!p.inStock}
                onClick={() => {
                  cart.add(p, qty);
                  setAdded(true);
                }}
              >
                <ShoppingBag data-icon="inline-start" aria-hidden="true" />
                افزودن به سبد
              </Button>
            </div>
            {added && (
              <div role="status" className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-control bg-success-50 px-4 py-3 text-sm font-semibold text-success">
                به سبد خرید اضافه شد.
                <Button size="sm" variant="outline" onClick={() => navigate('/shop/cart')}>
                  مشاهدهٔ سبد و پرداخت
                </Button>
              </div>
            )}
            <CoachStoreLink path={`/shop/${p.slug}`} className="mt-4" />
            <p className="mt-6 flex items-center gap-2 text-[13px] text-ink-2">
              <Truck className="size-4" aria-hidden="true" />
              ارسال به سراسر ایران؛ پرداخت با کیف پول یا درگاه بانکی.
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
