import { useQuery } from '@tanstack/react-query';
import { ChevronRight, Lock, MapPin, Phone, UserCog, Users } from 'lucide-react';
import { Link, useParams } from 'react-router';
import { FormAlert } from '@/components/auth/fields';
import { EmptyState } from '@/components/common/EmptyState';
import { StatCard } from '@/components/common/StatCard';
import { Skeleton } from '@/components/ui/skeleton';
import { fetchOrgClub, sportKeys } from '@/features/sport-clubs/api';
import { faInt, faNum } from '@/lib/format';

/** `/org/clubs/:id` — one club: profile, coaches and counts only (controlled access, no student personal data). */
export default function OrgClubDetailPage() {
  const { id = '' } = useParams();
  const { data: c, isLoading, error } = useQuery({ queryKey: sportKeys.orgClub(id), queryFn: () => fetchOrgClub(id) });
  return (
    <div className="space-y-5">
      <Link to="/org/clubs" className="inline-flex items-center gap-1 text-sm font-bold text-ink-2 hover:text-ink">
        <ChevronRight className="size-4" aria-hidden="true" />
        باشگاه‌ها
      </Link>
      {isLoading ? (
        <Skeleton className="h-72 rounded-card" />
      ) : error || !c ? (
        <FormAlert>{error?.message ?? 'باشگاه یافت نشد.'}</FormAlert>
      ) : (
        <>
          <section className="rounded-card border border-line/70 bg-white p-5 shadow-card sm:p-7">
            <h1 className="text-[24px] leading-tight font-extrabold text-ink sm:text-h2">{c.name}</h1>
            <div className="mt-2 flex flex-wrap gap-x-5 gap-y-1.5 text-sm text-ink-2">
              <span className="inline-flex items-center gap-1.5">
                <MapPin className="size-4" aria-hidden="true" />
                {[c.address, c.cityName, c.provinceName].filter(Boolean).join('، ')}
              </span>
              {c.phone && (
                <span className="inline-flex items-center gap-1.5">
                  <Phone className="size-4" aria-hidden="true" />
                  <span dir="ltr">{faNum(c.phone)}</span>
                </span>
              )}
            </div>
            <div className="mt-3 flex flex-wrap gap-1.5">
              {c.disciplines.map((d) => (
                <span key={d.id} className="rounded-pill bg-primary-50 px-3 py-1 text-[13px] font-semibold text-primary">
                  {d.name}
                </span>
              ))}
            </div>
            {c.description && <p className="mt-4 text-sm leading-7 text-ink-2">{c.description}</p>}
          </section>

          <div className="grid gap-4 sm:grid-cols-2">
            <StatCard icon={UserCog} label="مربیان فعال" value={c.coachCount} tone="primary" />
            <StatCard icon={Users} label="هنرجویان" value={c.studentCount} tone="success" />
          </div>

          <section className="rounded-card border border-line/70 bg-white shadow-card" aria-labelledby="org-coaches">
            <h2 id="org-coaches" className="border-b border-line px-5 py-4 text-base font-extrabold text-ink">
              مربیان
            </h2>
            {c.coaches.length ? (
              <ul className="divide-y divide-line">
                {c.coaches.map((co) => (
                  <li key={`${co.coachCode}-${co.name}`} className="flex flex-wrap items-center gap-3 px-5 py-4">
                    <div className="min-w-[140px] flex-1">
                      <p className="font-bold text-ink">{co.name}</p>
                      <p className="mt-0.5 text-[13px] text-ink-2">
                        {[co.coachCode && `کد ${faNum(co.coachCode)}`, co.disciplines.map((d) => d.name).join('، ')].filter(Boolean).join(' · ')}
                      </p>
                    </div>
                    <span className="text-[13px] font-semibold text-ink">{`${faInt(co.studentCount)} هنرجو`}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <EmptyState className="m-5" icon={UserCog} title="هنوز مربی فعالی در این باشگاه نیست" />
            )}
          </section>
          <p className="flex items-center gap-2 text-[13px] text-ink-2">
            <Lock className="size-4 shrink-0" aria-hidden="true" />
            اطلاعات شخصی هنرجویان در پنل نظارت نمایش داده نمی‌شود.
          </p>
        </>
      )}
    </div>
  );
}
