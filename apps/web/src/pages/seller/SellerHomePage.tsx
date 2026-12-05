import { GettingStarted } from '@/features/onboarding/GettingStarted';
import { useQuery } from '@tanstack/react-query';
import { ArrowLeft, ExternalLink, HandCoins, Package, Store, TrendingUp, Truck } from 'lucide-react';
import { Link } from 'react-router';
import { FormAlert } from '@/components/auth/fields';
import { StatCard } from '@/components/common/StatCard';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { fetchSellerDashboard, fetchSellerStore, sellerKeys } from '@/features/seller/api';
import { faMoney } from '@/lib/format';

/** `/seller` — store owner home: this month's sales, parts waiting to ship, settled income. */
export default function SellerHomePage() {
  const d = useQuery({ queryKey: sellerKeys.dashboard, queryFn: fetchSellerDashboard });
  const store = useQuery({ queryKey: sellerKeys.store, queryFn: fetchSellerStore });
  if (d.isLoading) return <Skeleton className="h-72 rounded-card" />;
  if (d.error || !d.data) return <FormAlert>{d.error?.message ?? 'خطا'}</FormAlert>;
  const s = store.data;
  return (
    <div className="space-y-5 lg:space-y-6">
      <section className="relative overflow-hidden rounded-card bg-navy p-6 text-white sm:p-8">
        <Store aria-hidden="true" className="pointer-events-none absolute -bottom-6 end-4 size-40 text-white/[0.05]" />
        <p className="text-[13px] text-white/60">پنل فروشنده</p>
        <h1 className="mt-1 text-[26px] leading-tight font-black sm:text-[34px]">{s?.name ?? 'فروشگاه من'}</h1>
        {s && !s.active && (
          <p className="mt-3 max-w-[560px] rounded-control bg-white/10 px-3 py-2 text-sm leading-7">
            فروشگاه شما توسط مدیر سایت غیرفعال شده است و محصولاتتان در فروشگاه نمایش داده نمی‌شوند.
          </p>
        )}
        {s && (
          <Button asChild variant="secondary" size="sm" className="mt-4">
            <Link to={`/shop/store/${encodeURIComponent(s.slug)}`}>
              <ExternalLink data-icon="inline-start" aria-hidden="true" />
              صفحهٔ فروشگاه
            </Link>
          </Button>
        )}
      </section>
      <GettingStarted role="seller" />
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard icon={TrendingUp} label="فروش این ماه" value={faMoney(d.data.salesThisMonth)} tone="primary" />
        <StatCard icon={Truck} label="آمادهٔ ارسال" value={d.data.toShip} tone={d.data.toShip ? 'saffron' : 'success'} />
        <StatCard icon={HandCoins} label="درآمد تسویه‌شده" value={faMoney(d.data.settledIncome)} tone="success" />
        <StatCard icon={Package} label="محصولات" value={d.data.productCount} tone="navy" />
      </div>
      <p className="text-[13px] leading-6 text-ink-2">
        هر سفارش پس از تأیید دریافت توسط خریدار (یا خودکار ۱۰ روز پس از ارسال) با کسر کارمزد سِکو به کیف پول شما واریز می‌شود.
      </p>
      <div className="flex flex-wrap gap-2">
        <Button asChild>
          <Link to="/seller/orders">
            سفارش‌ها
            <ArrowLeft aria-hidden="true" />
          </Link>
        </Button>
        <Button asChild variant="outline">
          <Link to="/seller/products">محصولات</Link>
        </Button>
      </div>
    </div>
  );
}
