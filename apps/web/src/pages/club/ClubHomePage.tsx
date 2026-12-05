import { GettingStarted } from '@/features/onboarding/GettingStarted';
import { ArrowLeft, Building2, MapPin, Phone, UserCog, Users } from 'lucide-react';
import { Link } from 'react-router';
import { FormAlert } from '@/components/auth/fields';
import { StatCard } from '@/components/common/StatCard';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { useClubCoaches, useClubProfile } from '@/features/sport-clubs/api';
import { NoClubProfile } from '@/features/sport-clubs/NoClubProfile';
import { faInt, faNum } from '@/lib/format';

/** `/club` — club manager home: club card, counts and the next steps. */
export default function ClubHomePage() {
  const profile = useClubProfile();
  const coaches = useClubCoaches(profile.data !== null && !profile.isLoading);
  const p = profile.data;
  const pending = coaches.data?.filter((c) => c.status === 'pending').length ?? 0;

  if (profile.isLoading) return <Skeleton className="h-72 rounded-card" />;
  if (profile.error) return <FormAlert>{profile.error.message}</FormAlert>;
  if (!p) {
    return (
      <div className="space-y-5">
        <h1 className="text-[26px] leading-tight font-extrabold text-ink sm:text-h1">پنل مدیر باشگاه</h1>
        <NoClubProfile />
      </div>
    );
  }

  return (
    <div className="space-y-5 lg:space-y-6">
      <section className="relative overflow-hidden rounded-card bg-navy p-6 text-white sm:p-8">
        <Building2 aria-hidden="true" className="pointer-events-none absolute -bottom-6 end-4 size-40 text-white/[0.05]" />
        <p className="text-[13px] text-white/60">باشگاه شما</p>
        <h1 className="mt-1 text-[26px] leading-tight font-black sm:text-[34px]">{p.name}</h1>
        <div className="mt-3 flex flex-wrap gap-x-5 gap-y-2 text-sm text-white/80">
          <span className="inline-flex items-center gap-1.5">
            <MapPin className="size-4" aria-hidden="true" />
            {[p.cityName, p.provinceName].filter(Boolean).join('، ')}
          </span>
          {p.phone && (
            <span className="inline-flex items-center gap-1.5">
              <Phone className="size-4" aria-hidden="true" />
              <span dir="ltr">{faNum(p.phone)}</span>
            </span>
          )}
        </div>
        <div className="mt-4 flex flex-wrap gap-2">
          {p.disciplines.map((d) => (
            <span key={d.id} className="rounded-pill bg-white/10 px-3 py-1 text-[13px] font-semibold">
              {d.name}
            </span>
          ))}
        </div>
      </section>

      <GettingStarted role="club_manager" />

      <div className="grid gap-4 sm:grid-cols-2">
        <StatCard icon={UserCog} label="مربیان فعال" value={p.coachCount} tone="primary" />
        <StatCard icon={Users} label="هنرجویان" value={p.studentCount} tone="success" />
      </div>
      {pending > 0 && <p className="rounded-card bg-warning-50 p-4 text-sm font-semibold text-warning">{`${faInt(pending)} دعوت در انتظار پذیرش`}</p>}

      <div className="grid gap-3 sm:grid-cols-3">
        {[
          { to: '/club/coaches', label: 'مدیریت مربیان' },
          { to: '/club/students', label: 'فهرست هنرجویان' },
          { to: '/club/profile', label: 'ویرایش پروفایل باشگاه' },
        ].map((l) => (
          <Button key={l.to} asChild variant="outline" className="h-12 justify-between">
            <Link to={l.to}>
              {l.label}
              <ArrowLeft aria-hidden="true" />
            </Link>
          </Button>
        ))}
      </div>
    </div>
  );
}
