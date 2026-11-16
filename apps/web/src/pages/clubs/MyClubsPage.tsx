import { ArrowLeft, Award, FileBadge } from 'lucide-react';
import { Link } from 'react-router';
import { EmptyState } from '@/components/common/EmptyState';
import { StatusBadge } from '@/components/common/StatusBadge';
import { Skeleton } from '@/components/ui/skeleton';
import { useClubs, useMembership, useMyCertificates } from '@/features/clubs/api';
import { feeLabel } from '@/features/clubs/steps';
import type { ProClub } from '@/features/clubs/types';
import { faDate } from '@/lib/format';

function ClubRow({ club }: { club: ProClub }) {
  const m = useMembership(club.slug);
  return (
    <li>
      <Link
        to={`/professional-clubs/${club.slug}`}
        className="flex flex-wrap items-center gap-3 rounded-card border border-line/70 bg-white p-4 hover:bg-surface focus-visible:ring-3 focus-visible:ring-primary/40 focus-visible:outline-none"
      >
        <span className="grid size-12 shrink-0 place-items-center rounded-control bg-navy text-saffron">
          <Award className="size-6" aria-hidden="true" />
        </span>
        <span className="min-w-[150px] flex-1">
          <span className="block truncate font-bold text-ink">{club.title}</span>
          <span className="mt-0.5 block text-[13px] text-ink-2">{`حق عضویت: ${feeLabel(club.fee)}`}</span>
        </span>
        {m.data ? <StatusBadge status={m.data.status} /> : <Skeleton className="h-7 w-24 rounded-pill" />}
        <ArrowLeft className="size-4 shrink-0 text-ink-2" aria-hidden="true" />
      </Link>
    </li>
  );
}

/** `/<role>/clubs` inside the dashboard: the user's professional-club memberships and certificates. */
export function MyClubsPage() {
  const clubs = useClubs();
  const certs = useMyCertificates();
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-[26px] leading-tight font-extrabold text-ink sm:text-h1">کلوب حرفه‌ای‌ها</h1>
        <p className="mt-1 text-sm text-ink-2">عضویت، پرداخت و داوری ویدیو؛ گواهی رسمی با شماره و QR.</p>
      </div>

      <section aria-labelledby="my-clubs">
        <h2 id="my-clubs" className="mb-3 text-base font-extrabold text-ink">
          کلوب‌ها
        </h2>
        {clubs.isLoading ? (
          <Skeleton className="h-20 rounded-card" />
        ) : clubs.data?.length ? (
          <ul className="space-y-3">
            {clubs.data.map((c) => (
              <ClubRow key={c.id} club={c} />
            ))}
          </ul>
        ) : (
          <EmptyState className="bg-white" icon={Award} title="فعلاً کلوبی برای عضویت باز نیست" description={clubs.error?.message} />
        )}
      </section>

      <section aria-labelledby="my-certs">
        <h2 id="my-certs" className="mb-3 text-base font-extrabold text-ink">
          گواهی‌های من
        </h2>
        {certs.isLoading ? (
          <Skeleton className="h-20 rounded-card" />
        ) : certs.data?.length ? (
          <ul className="grid gap-3 md:grid-cols-2">
            {certs.data.map((c) => (
              <li key={c.code}>
                <Link
                  to={`/certificates/${c.code}`}
                  className="flex items-center gap-3 rounded-card border border-line/70 bg-white p-4 hover:bg-surface focus-visible:ring-3 focus-visible:ring-primary/40 focus-visible:outline-none"
                >
                  <span className="grid size-12 shrink-0 place-items-center rounded-full bg-saffron-50 text-[#9A6400]">
                    <FileBadge className="size-6" aria-hidden="true" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-bold text-ink">{c.clubTitle}</span>
                    <span className="mt-0.5 block text-[13px] text-ink-2">
                      <span dir="ltr">{c.code}</span>
                      {` · ${faDate(c.issuedAt)}`}
                    </span>
                  </span>
                  {c.status === 'revoked' ? (
                    <StatusBadge status="rejected" label="باطل‌شده" />
                  ) : (
                    <StatusBadge status="certificate_issued" label="معتبر" />
                  )}
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <EmptyState
            className="bg-white"
            icon={FileBadge}
            title="هنوز گواهی‌ای ندارید"
            description="پس از تأیید ویدیوی شما در یک کلوب، گواهی اینجا نمایش داده می‌شود."
          />
        )}
      </section>
    </div>
  );
}

export default MyClubsPage;
