import { useQuery } from '@tanstack/react-query';
import { ArrowLeft, Building2, Network, UserCog, Users } from 'lucide-react';
import { Link } from 'react-router';
import { FormAlert } from '@/components/auth/fields';
import { StatCard } from '@/components/common/StatCard';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { fetchOrgSummary, sportKeys } from '@/features/sport-clubs/api';

/** `/org` — legal entity home: read-only oversight of clubs in the organization's province. */
export default function OrgHomePage() {
  const { data, isLoading, error } = useQuery({ queryKey: sportKeys.orgSummary, queryFn: fetchOrgSummary });
  if (isLoading) return <Skeleton className="h-72 rounded-card" />;
  if (error || !data) return <FormAlert>{error?.message ?? 'خطا'}</FormAlert>;
  return (
    <div className="space-y-5 lg:space-y-6">
      <section className="relative overflow-hidden rounded-card bg-navy p-6 text-white sm:p-8">
        <Building2 aria-hidden="true" className="pointer-events-none absolute -bottom-6 end-4 size-40 text-white/[0.05]" />
        <p className="text-[13px] text-white/60">{`پنل نظارت · استان ${data.provinceName}`}</p>
        <h1 className="mt-1 text-[26px] leading-tight font-black sm:text-[34px]">{data.organizationName}</h1>
        <p className="mt-3 max-w-[560px] text-sm leading-7 text-white/75">
          دسترسی کنترل‌شده: باشگاه‌ها، مربیان و تعداد هنرجویان استان را می‌بینید؛ اطلاعات شخصی هنرجویان نمایش داده نمی‌شود.
        </p>
      </section>
      <div className="grid gap-4 sm:grid-cols-3">
        <StatCard icon={Network} label="باشگاه‌ها" value={data.clubCount} tone="navy" />
        <StatCard icon={UserCog} label="مربیان فعال" value={data.coachCount} tone="primary" />
        <StatCard icon={Users} label="هنرجویان" value={data.studentCount} tone="success" />
      </div>
      <Button asChild className="w-full sm:w-auto">
        <Link to="/org/clubs">
          باشگاه‌های استان
          <ArrowLeft aria-hidden="true" />
        </Link>
      </Button>
    </div>
  );
}
