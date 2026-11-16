import { useQuery } from '@tanstack/react-query';
import { ChevronLeft, ReceiptText } from 'lucide-react';
import { Link } from 'react-router';
import { EmptyState } from '@/components/common/EmptyState';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { commerceKeys, fetchMyOrders } from '@/features/commerce/api';
import { card, OrderStatusBadge } from '@/features/commerce/ui';
import { faDate, faMoney, faNum } from '@/lib/format';
import { cn } from '@/lib/utils';
import { ShopBar, WRAP } from './parts';
import { BackLink } from './ProductPage';

/** /shop/orders — the signed-in user's orders. */
export default function OrdersPage() {
  const q = useQuery({ queryKey: commerceKeys.orders, queryFn: fetchMyOrders });
  return (
    <div className={cn(WRAP, 'py-8 sm:py-12')}>
      <ShopBar title="سفارش‌های من" back={<BackLink to="/shop" label="فروشگاه" />} />
      {q.isLoading ? (
        <Skeleton className="mt-6 h-48" />
      ) : q.isError ? (
        <p className="mt-6 text-sm text-danger">{(q.error as Error).message}</p>
      ) : !q.data?.items.length ? (
        <EmptyState
          className="mt-6 bg-white"
          icon={ReceiptText}
          title="هنوز سفارشی ثبت نکرده‌اید"
          action={
            <Button asChild>
              <Link to="/shop">رفتن به فروشگاه</Link>
            </Button>
          }
        />
      ) : (
        <ul className={cn(card, 'mt-6 divide-y divide-line')}>
          {q.data.items.map((o) => (
            <li key={o.id}>
              <Link to={`/shop/orders/${o.id}`} className="flex items-center gap-3 p-4 hover:bg-surface sm:p-5">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-extrabold text-ink">سفارش {faNum(o.number)}</span>
                    <OrderStatusBadge status={o.status} />
                  </div>
                  <div className="mt-1 truncate text-xs text-ink-2">
                    {faDate(o.createdAt)} · {o.items.map((i) => i.title).join('، ')}
                  </div>
                </div>
                <span className="shrink-0 text-sm font-extrabold text-ink">{faMoney(o.total)}</span>
                <ChevronLeft className="size-4 shrink-0 text-ink-2" aria-hidden="true" />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
