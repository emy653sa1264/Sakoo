import { useQuery } from '@tanstack/react-query';
import { MapPin, PackageSearch, Store } from 'lucide-react';
import { Link, useParams } from 'react-router';
import { EmptyState } from '@/components/common/EmptyState';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { fetchStore } from '@/features/commerce/api';
import { card, StoredImage } from '@/features/commerce/ui';
import { cn } from '@/lib/utils';
import { ProductCard, ShopBar, WRAP } from './parts';
import { BackLink } from './ProductPage';

/** /shop/store/:slug — a seller's store: logo, name, city, description and its active products. */
export default function StorePage() {
  const { slug = '' } = useParams();
  const q = useQuery({ queryKey: ['shop', 'store', slug], queryFn: () => fetchStore(slug) });
  const s = q.data?.store;
  return (
    <div className={cn(WRAP, 'py-8 sm:py-12')}>
      <BackLink to="/shop" label="فروشگاه" />
      {q.isLoading ? (
        <Skeleton className="h-40 rounded-card" />
      ) : !s ? (
        <EmptyState
          className="mt-4 bg-white"
          icon={Store}
          title="این فروشگاه پیدا نشد"
          description={(q.error as Error | null)?.message}
          action={
            <Button asChild variant="outline">
              <Link to="/shop">بازگشت به فروشگاه</Link>
            </Button>
          }
        />
      ) : (
        <>
          <section aria-label="دربارهٔ فروشگاه" className={cn(card, 'flex flex-col gap-5 p-5 sm:flex-row sm:items-center sm:p-6')}>
            <StoredImage fileId={s.logoFileId} seed={s.slug} alt={`لوگوی ${s.name}`} className="size-24 shrink-0 rounded-[20px]" />
            <div className="min-w-0 flex-1">
              <ShopBar title={s.name} />
              {s.cityName && (
                <p className="mt-2 flex items-center gap-1.5 text-sm text-ink-2">
                  <MapPin className="size-4" aria-hidden="true" />
                  <span>{s.cityName}</span>
                </p>
              )}
              {s.description && <p className="mt-3 text-body whitespace-pre-line text-ink-2">{s.description}</p>}
            </div>
          </section>
          {q.data!.items.length === 0 ? (
            <EmptyState className="mt-8 bg-white" icon={PackageSearch} title="این فروشگاه فعلاً محصولی ندارد" />
          ) : (
            <ul aria-label={`محصولات ${s.name}`} className="mt-8 grid grid-cols-2 gap-x-4 gap-y-8 lg:grid-cols-4">
              {q.data!.items.map((p) => (
                <li key={p.id}>
                  <ProductCard p={p} />
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </div>
  );
}
