import { useQuery } from '@tanstack/react-query';
import { CalendarClock, CalendarDays, CircleCheck, CircleAlert, MapPin } from 'lucide-react';
import { Link } from 'react-router';
import { EmptyState } from '@/components/common/EmptyState';
import { Button } from '@/components/ui/button';
import { useStudentClasses } from '@/features/family/api';
import type { StudentClass } from '@/features/family/types';
import { CoachRow, meetingLabel, PageTitle, QueryGate } from '@/features/family/ui';
import { scheduleSummary } from '@/features/coach/labels';
import { fetchTuition, tuitionKeys, type TuitionRow } from '@/features/tuition/api';
import { faMoney } from '@/lib/format';

function FeeStatus({ fee }: { fee?: TuitionRow }) {
  if (!fee) return null;
  const month = fee.periodName.split(' ')[0];
  if (fee.status === 'paid')
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-success-50 px-2.5 py-1 text-caption font-bold text-success">
        <CircleCheck className="size-3.5" aria-hidden="true" />
        <span>شهریهٔ {month} پرداخت شد</span>
      </span>
    );
  return (
    <span className="flex flex-wrap items-center gap-2">
      <span className="inline-flex items-center gap-1 rounded-full bg-warning-50 px-2.5 py-1 text-caption font-bold text-warning">
        <CircleAlert className="size-3.5" aria-hidden="true" />
        <span>شهریهٔ {month} پرداخت نشده</span>
      </span>
      <Button asChild size="sm">
        <Link to="/student/payments">پرداخت</Link>
      </Button>
    </span>
  );
}

function ClassCard({ c, fee }: { c: StudentClass; fee?: TuitionRow }) {
  return (
    <article aria-label={c.title} className="min-w-0 rounded-card border border-line/70 bg-white p-4 sm:p-5">
      <div className="flex items-start gap-3">
        <span className="grid size-11 shrink-0 place-items-center rounded-control bg-primary-50 text-primary">
          <CalendarDays className="size-5" aria-hidden="true" />
        </span>
        <div className="min-w-0">
          <h2 className="text-base font-bold text-ink">{c.title}</h2>
          <p className="text-caption font-normal text-ink-2">{[c.disciplineName, c.level].filter(Boolean).join(' · ')}</p>
        </div>
      </div>

      <dl className="mt-4 space-y-2 text-sm">
        <div className="flex items-start gap-2">
          <dt className="sr-only">برنامهٔ هفتگی</dt>
          <CalendarDays className="mt-0.5 size-4 shrink-0 text-ink-2" aria-hidden="true" />
          <dd className="text-ink">{scheduleSummary(c.schedule)}</dd>
        </div>
        {c.location && (
          <div className="flex items-start gap-2">
            <dt className="sr-only">محل</dt>
            <MapPin className="mt-0.5 size-4 shrink-0 text-ink-2" aria-hidden="true" />
            <dd className="text-ink">{c.location}</dd>
          </div>
        )}
        <div className="flex items-start gap-2">
          <dt className="sr-only">جلسهٔ بعد</dt>
          <CalendarClock className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden="true" />
          <dd className={c.nextSession ? 'font-bold text-primary' : 'text-ink-2'}>
            {c.nextSession ? `جلسهٔ بعد: ${meetingLabel(c.nextSession)}` : 'جلسهٔ پیش‌رو در هفتهٔ آینده نیست'}
          </dd>
        </div>
      </dl>

      <div className="mt-4 rounded-control bg-surface p-3">
        <CoachRow name={c.coachName} subtitle="مربی کلاس" />
      </div>

      <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-line pt-3">
        <p className="text-sm text-ink-2">
          شهریهٔ ماهانه: <span className="font-black text-ink">{faMoney(c.feeToman)}</span>
        </p>
        <FeeStatus fee={fee} />
      </div>
    </article>
  );
}

/** /student/classes — enrolled classes: schedule, next session, coach and this month's fee status. */
export default function StudentClassesPage() {
  const q = useStudentClasses();
  const tuition = useQuery({ queryKey: tuitionKeys.list(), queryFn: () => fetchTuition() });
  const current = new Map((tuition.data ?? []).filter((r) => r.current).map((r) => [r.classId, r]));

  return (
    <div className="space-y-4 lg:space-y-5">
      <PageTitle title="کلاس‌های من" subtitle="زمان جلسه‌ها، مربی و وضعیت شهریهٔ این ماه" />
      <QueryGate isLoading={q.isLoading} error={q.error} retry={() => q.refetch()}>
        {q.data?.length ? (
          <div className="grid gap-4 lg:grid-cols-2">
            {q.data.map((c) => (
              <ClassCard key={c.id} c={c} fee={current.get(c.id)} />
            ))}
          </div>
        ) : (
          <EmptyState
            className="bg-white"
            icon={CalendarDays}
            title="هنوز در کلاسی ثبت نشده‌اید"
            description="وقتی مربی شما را به کلاسی اضافه کند، زمان جلسه‌ها اینجا دیده می‌شود."
          />
        )}
      </QueryGate>
    </div>
  );
}
