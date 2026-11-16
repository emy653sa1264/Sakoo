import { ArrowLeft, Award, BadgeCheck } from 'lucide-react';
import { Link } from 'react-router';
import { EmptyState } from '@/components/common/EmptyState';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { useClubs } from '@/features/clubs/api';
import { faMoney, faNum } from '@/lib/format';

/** `/professional-clubs` — catalog of published professional clubs. */
export function ClubsListPage() {
  const { data, isLoading, error } = useClubs();
  return (
    <div className="mx-auto max-w-[1200px] px-4 py-8 sm:px-6 sm:py-12">
      <p className="text-sm font-bold text-primary">کلوب حرفه‌ای‌ها</p>
      <h1 className="mt-2 text-[28px] leading-tight font-black text-ink sm:text-h1">از ویدیو تا گواهی قابل استعلام</h1>
      <p className="mt-3 max-w-[640px] text-[15px] leading-8 text-ink-2">
        عضویت، پرداخت و تأیید دستاورد سه مرحلهٔ جدا هستند. پرداخت به معنی تأیید نیست؛ گواهی فقط بعد از داوری صادر می‌شود و هرکس با
        شماره یا QR اصالتش را می‌سنجد.
      </p>

      <div className="mt-8 grid gap-5 md:grid-cols-2 lg:grid-cols-3">
        {isLoading && [0, 1, 2].map((i) => <Skeleton key={i} className="h-64 rounded-card" />)}
        {data?.map((c) => (
          <Link
            key={c.id}
            to={`/professional-clubs/${c.slug}`}
            className="group flex flex-col overflow-hidden rounded-card border border-line/70 bg-white shadow-card transition-shadow hover:shadow-lg focus-visible:ring-3 focus-visible:ring-primary/40 focus-visible:outline-none"
          >
            <div className="relative h-32 overflow-hidden bg-navy p-5 text-white">
              <span aria-hidden="true" className="absolute -bottom-6 end-3 text-[96px] leading-none font-black text-white/[0.06]">
                ۱۸۰°
              </span>
              <Award className="size-8 text-saffron" aria-hidden="true" />
              <h2 className="mt-3 text-xl font-extrabold">{c.title}</h2>
            </div>
            <div className="flex flex-1 flex-col p-5">
              <p className="line-clamp-3 text-sm leading-7 text-ink-2">{c.description}</p>
              <div className="mt-auto flex items-center justify-between gap-3 pt-4">
                <span className="text-sm font-bold text-ink">{c.fee ? faMoney(c.fee) : 'رایگان'}</span>
                <span className="inline-flex items-center gap-1 text-[13px] font-bold text-primary">
                  {`داوری تا ${faNum(c.reviewDays)} روز`}
                  <ArrowLeft className="size-4 transition-transform group-hover:-translate-x-0.5" aria-hidden="true" />
                </span>
              </div>
            </div>
          </Link>
        ))}
      </div>

      {(error || data?.length === 0) && (
        <EmptyState className="mt-6 bg-white" icon={Award} title="فعلاً کلوبی برای عضویت باز نیست" description={error?.message} />
      )}

      <div className="mt-10 flex flex-col items-start gap-4 rounded-card bg-primary-50 p-5 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="font-bold text-ink">گواهی کسی را می‌خواهید بسنجید؟</p>
          <p className="mt-1 text-sm text-ink-2">با شمارهٔ گواهی یا اسکن QR، بدون نیاز به ورود.</p>
        </div>
        <Button asChild variant="outline">
          <Link to="/verify-certificate">
            <BadgeCheck data-icon="inline-start" aria-hidden="true" />
            استعلام گواهی
          </Link>
        </Button>
      </div>
    </div>
  );
}

export default ClubsListPage;
