import { ArrowLeft, Check, MessageSquareWarning, Star, Video } from 'lucide-react';
import type { ReactNode } from 'react';
import { Link, useParams } from 'react-router';
import { EmptyState } from '@/components/common/EmptyState';
import { StatusBadge } from '@/components/common/StatusBadge';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { useClub, useMembership } from '@/features/clubs/api';
import { AppealSection } from '@/features/clubs/AppealSection';
import { MembershipPath } from '@/features/clubs/MembershipPath';
import { currentHeadline, membershipSteps } from '@/features/clubs/steps';
import { hasMembership, type Membership, type ProClub } from '@/features/clubs/types';
import { useAuth } from '@/lib/auth';
import { faMoney, faNum } from '@/lib/format';
import { cn } from '@/lib/utils';

const PAID = new Set(['payment_completed', 'video_pending', 'under_review', 'correction_required', 'approved', 'certificate_issued']);

/** Primary action for the visitor / member, or null when they only have to wait. */
function memberAction(slug: string, signedIn: boolean, m: Membership | undefined): { label: string; to: string } | null {
  const join = `/professional-clubs/${slug}/join`;
  if (!signedIn) return { label: 'عضویت در کلوب', to: `/login?next=${encodeURIComponent(join)}` };
  switch (m?.status) {
    case undefined:
      return { label: 'عضویت در کلوب', to: join };
    case 'rejected':
      // A pending appeal blocks starting over (the server refuses it too).
      return m.appeal?.status === 'pending' ? null : { label: 'شروع دوباره', to: join };
    case 'registered':
    case 'payment_pending':
      return { label: 'پرداخت حق عضویت', to: join };
    case 'payment_completed':
    case 'video_pending':
      return { label: 'ارسال ویدیو', to: join };
    case 'correction_required':
      return { label: 'ارسال دوبارهٔ ویدیو', to: join };
    case 'certificate_issued':
      return m.certificateCode ? { label: 'مشاهدهٔ گواهی', to: `/certificates/${m.certificateCode}` } : null;
    default:
      return null;
  }
}

function Hero({ club, m, action }: { club: ProClub; m?: Membership; action: ReactNode }) {
  const head = m ? currentHeadline(m) : null;
  return (
    <section className="relative overflow-hidden rounded-[28px] bg-navy p-6 text-white sm:p-9">
      <span aria-hidden="true" className="pointer-events-none absolute -bottom-10 end-6 text-[160px] leading-none font-black text-white/[0.04] select-none sm:text-[220px]">
        ۱۸۰°
      </span>
      <div className="relative flex flex-col gap-6 lg:flex-row lg:items-center lg:justify-between">
        <div className="max-w-[620px]">
          {m && PAID.has(m.status) && (
            <span className="inline-flex h-7 items-center gap-1.5 rounded-pill bg-saffron-50 px-3 text-[12px] font-bold text-[#9A6400]">
              <Star className="size-3.5" aria-hidden="true" />
              عضو کلوب هستید
            </span>
          )}
          <h1 className="mt-3 text-[28px] leading-tight font-black sm:text-[40px]">{club.title}</h1>
          <p className="mt-3 text-[15px] leading-8 text-white/80">{club.description}</p>
          <p className="mt-2 text-[13px] text-white/60">
            {`حق عضویت: ${club.fee ? faMoney(club.fee) : 'رایگان'} · داوری تا ${faNum(club.reviewDays)} روز کاری`}
          </p>
          {action && <div className="mt-5">{action}</div>}
        </div>
        {head && (
          <div className="w-full shrink-0 rounded-card border border-white/15 bg-white/[0.07] p-5 backdrop-blur lg:w-[260px]">
            <p className="text-[12px] text-white/60">وضعیت فعلی شما</p>
            <p className="mt-2 text-lg font-extrabold">{head.title}</p>
            {head.lines.map((l) => (
              <p key={l} className="mt-1.5 text-[13px] text-white/75">
                {l}
              </p>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}

function ListCard({ title, items, icon }: { title: string; items: string[]; icon: 'check' | 'video' }) {
  const Icon = icon === 'check' ? Check : Video;
  return (
    <section className="rounded-card border border-line/70 bg-white p-5 shadow-card sm:p-6">
      <h2 className="text-base font-extrabold text-ink">{title}</h2>
      <ul className="mt-4 space-y-3">
        {items.map((t) => (
          <li key={t} className="flex items-start gap-2.5 text-sm leading-6 text-ink-2">
            <Icon className={cn('mt-1 size-4 shrink-0', icon === 'check' ? 'text-success' : 'text-primary')} aria-hidden="true" />
            <span dir="auto">{t}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** `/professional-clubs/:slug` — board 07 club page with the member's live membership path. */
export function ClubDetailPage() {
  const { slug = '' } = useParams();
  const { status } = useAuth();
  const signedIn = status === 'authenticated';
  const clubQ = useClub(slug);
  const memQ = useMembership(slug, signedIn && clubQ.isSuccess);
  const m = hasMembership(memQ.data) ? memQ.data : undefined;

  if (clubQ.isLoading) {
    return (
      <div className="mx-auto max-w-[1200px] space-y-5 px-4 py-8 sm:px-6">
        <Skeleton className="h-64 rounded-[28px]" />
        <Skeleton className="h-40 rounded-card" />
      </div>
    );
  }
  if (!clubQ.data) {
    return (
      <div className="mx-auto max-w-[1200px] px-4 py-12 sm:px-6">
        <EmptyState
          className="bg-white"
          icon={Star}
          title="این کلوب پیدا نشد"
          description={clubQ.error?.message}
          action={
            <Button asChild variant="outline">
              <Link to="/professional-clubs">همهٔ کلوب‌ها</Link>
            </Button>
          }
        />
      </div>
    );
  }

  const club = clubQ.data;
  const act = signedIn && memQ.isLoading ? null : memberAction(club.slug, signedIn, m);
  const feedback = m && (m.status === 'correction_required' || m.status === 'rejected') ? m.review?.feedback : undefined;

  return (
    <div className="mx-auto max-w-[1200px] space-y-5 px-4 py-6 sm:space-y-6 sm:px-6 sm:py-10">
      <Hero
        club={club}
        m={m}
        action={
          act && (
            <Button asChild size="lg" className="bg-white text-navy shadow-none hover:bg-white/90">
              <Link to={act.to}>
                {act.label}
                <ArrowLeft data-icon="inline-end" aria-hidden="true" />
              </Link>
            </Button>
          )
        }
      />

      <section className="rounded-card border border-line/70 bg-white p-5 shadow-card sm:p-7" aria-labelledby="path-title">
        <div className="mb-6 flex items-center justify-between gap-3">
          <h2 id="path-title" className="text-base font-extrabold text-ink">
            مسیر عضویت و گواهی
          </h2>
          {m && <StatusBadge status={m.status} />}
        </div>
        <MembershipPath steps={membershipSteps(club, m)} />
        {feedback && (
          <div className="mt-6 flex items-start gap-3 rounded-card bg-primary-50 p-4">
            <MessageSquareWarning className="mt-0.5 size-5 shrink-0 text-primary" aria-hidden="true" />
            <div>
              <p className="text-sm font-bold text-primary">نظر داوران</p>
              <p className="mt-1 text-sm leading-7 text-ink">{feedback}</p>
            </div>
          </div>
        )}
      </section>

      {m && <AppealSection slug={club.slug} m={m} />}

      <div className="grid gap-5 md:grid-cols-2 sm:gap-6">
        <ListCard title="شرایط پذیرش" items={club.requirements} icon="check" />
        <ListCard title="استاندارد ضبط ویدیو" items={club.videoStandards} icon="video" />
      </div>
    </div>
  );
}

export default ClubDetailPage;
