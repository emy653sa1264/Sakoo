import { useQuery } from '@tanstack/react-query';
import { CalendarDays, CalendarPlus, ChevronLeft, MapPin, Plus, Users, Wallet } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router';
import { EmptyState } from '@/components/common/EmptyState';
import { Button } from '@/components/ui/button';
import { coachKeys, fetchClasses } from '@/features/coach/api';
import { scheduleSummary } from '@/features/coach/labels';
import { Chip, LoadError, Loading, PageHeader } from '@/features/coach/ui';
import { faInt, faMoney } from '@/lib/format';
import { cn } from '@/lib/utils';

/** Coach's classes: schedule, enrolment vs capacity and monthly fee. */
export default function ClassesPage() {
  const [archived, setArchived] = useState(false);
  const q = useQuery({ queryKey: coachKeys.classes(archived), queryFn: () => fetchClasses(archived) });

  return (
    <div>
      <PageHeader
        title="کلاس‌ها"
        subtitle={q.data ? `${faInt(q.data.filter((c) => c.active).length)} کلاس فعال` : undefined}
        actions={
          <Button asChild>
            <Link to="/coach/classes/new">
              <Plus aria-hidden="true" />
              کلاس جدید
            </Link>
          </Button>
        }
      />
      <label className="mb-4 inline-flex cursor-pointer items-center gap-2 text-sm text-ink-2">
        <input type="checkbox" className="size-4 accent-primary" checked={archived} onChange={(e) => setArchived(e.target.checked)} />
        نمایش کلاس‌های بایگانی‌شده
      </label>
      {q.isLoading ? (
        <Loading />
      ) : q.isError ? (
        <LoadError error={q.error} />
      ) : !q.data?.length ? (
        <EmptyState
          icon={CalendarPlus}
          className="bg-white"
          title="هنوز کلاسی نساخته‌اید"
          description="برای هر گروه، روزها و ساعت تمرین، ظرفیت و شهریه را تعیین کنید."
          action={
            <Button asChild>
              <Link to="/coach/classes/new">ساخت اولین کلاس</Link>
            </Button>
          }
        />
      ) : (
        <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {q.data.map((c) => {
            const full = c.studentCount >= c.capacity;
            return (
              <li key={c.id}>
                <Link
                  to={`/coach/classes/${c.id}`}
                  className={cn(
                    'flex h-full flex-col rounded-card border border-line/70 bg-white p-5 shadow-card transition-shadow hover:shadow-md',
                    !c.active && 'opacity-70',
                  )}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <h2 className="truncate text-[17px] font-extrabold text-ink">{c.title}</h2>
                      <p className="mt-0.5 text-caption font-normal text-ink-2">
                        {[c.disciplineName, c.level].filter(Boolean).join(' · ')}
                      </p>
                    </div>
                    {!c.active ? <Chip>بایگانی</Chip> : full ? <Chip tone="warning">تکمیل</Chip> : <ChevronLeft className="size-5 text-ink-2" aria-hidden="true" />}
                  </div>
                  <ul className="mt-4 space-y-2 text-[13px] text-ink-2">
                    <li className="flex items-center gap-2">
                      <CalendarDays className="size-4 shrink-0" aria-hidden="true" />
                      <span className="truncate">{scheduleSummary(c.schedule)}</span>
                    </li>
                    {c.location && (
                      <li className="flex items-center gap-2">
                        <MapPin className="size-4 shrink-0" aria-hidden="true" />
                        <span className="truncate">{c.location}</span>
                      </li>
                    )}
                  </ul>
                  <div className="mt-4 flex items-center justify-between gap-2 border-t border-line pt-3 text-[13px]">
                    <span className="flex items-center gap-1.5 font-semibold text-ink">
                      <Users className="size-4 text-primary" aria-hidden="true" />
                      <span>{`${faInt(c.studentCount)} از ${faInt(c.capacity)} هنرجو`}</span>
                    </span>
                    <span className="flex items-center gap-1.5 text-ink-2">
                      <Wallet className="size-4" aria-hidden="true" />
                      <span>{faMoney(c.feeToman)} / ماه</span>
                    </span>
                  </div>
                  <span className="mt-2 h-1.5 overflow-hidden rounded-pill bg-surface" aria-hidden="true">
                    <span
                      className={cn('block h-full rounded-pill', full ? 'bg-warning' : 'bg-primary')}
                      style={{ width: `${Math.min(100, (c.studentCount / c.capacity) * 100)}%` }}
                    />
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
