import { useQuery } from '@tanstack/react-query';
import { ChevronLeft, ClipboardList, Plus } from 'lucide-react';
import { Link } from 'react-router';
import { EmptyState } from '@/components/common/EmptyState';
import { Button } from '@/components/ui/button';
import { coachKeys, fetchPrograms } from '@/features/coach/api';
import { Chip, LoadError, Loading, PageHeader } from '@/features/coach/ui';
import { faInt, faRelative } from '@/lib/format';

/** «برنامهٔ تمرینی»: the coach's programs with progress through their weeks. */
export default function ProgramsPage() {
  const q = useQuery({ queryKey: coachKeys.programs(), queryFn: fetchPrograms });
  const newBtn = (
    <Button asChild>
      <Link to="/coach/programs/new">
        <Plus aria-hidden="true" />
        برنامهٔ جدید
      </Link>
    </Button>
  );
  return (
    <div>
      <PageHeader title="برنامهٔ تمرینی" subtitle="از قالب استاندارد شروع کنید و برای کلاس‌ها شخصی‌سازی کنید." actions={newBtn} />
      {q.isLoading ? (
        <Loading />
      ) : q.isError ? (
        <LoadError error={q.error} />
      ) : !q.data?.length ? (
        <EmptyState
          icon={ClipboardList}
          className="bg-white"
          title="هنوز برنامه‌ای ندارید"
          description="قالب‌ها بر اساس سرفصل‌های فدراسیون‌ها تنظیم شده و بعداً قابل ویرایش‌اند."
          action={newBtn}
        />
      ) : (
        <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {q.data.map((p) => {
            const pct = Math.round((p.currentWeek / p.weeks) * 100);
            const assigned = p.classIds.length + p.studentIds.length > 0;
            return (
              <li key={p.id}>
                <Link to={`/coach/programs/${p.id}`} className="flex h-full flex-col rounded-card border border-line/70 bg-white p-5 shadow-card hover:shadow-md">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <h2 className="truncate text-[17px] font-extrabold text-ink">{p.title}</h2>
                      <p className="mt-0.5 text-caption font-normal text-ink-2">{[p.disciplineName, p.level].filter(Boolean).join(' · ')}</p>
                    </div>
                    <ChevronLeft className="size-5 shrink-0 text-ink-2" aria-hidden="true" />
                  </div>
                  <div className="mt-4 flex items-center justify-between text-[13px]">
                    <span className="font-bold text-ink">{`هفتهٔ ${faInt(p.currentWeek)} از ${faInt(p.weeks)}`}</span>
                    <span className="text-ink-2">{faInt(pct)}٪ دوره</span>
                  </div>
                  <span className="mt-2 h-1.5 overflow-hidden rounded-pill bg-surface" aria-hidden="true">
                    <span className="block h-full rounded-pill bg-primary" style={{ width: `${pct}%` }} />
                  </span>
                  <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-line pt-3 text-caption font-normal text-ink-2">
                    {assigned ? (
                      <Chip tone="primary">
                        {[p.classIds.length ? `${faInt(p.classIds.length)} کلاس` : null, p.studentIds.length ? `${faInt(p.studentIds.length)} هنرجو` : null]
                          .filter(Boolean)
                          .join(' · ')}
                      </Chip>
                    ) : (
                      <Chip tone="warning">به کلاسی اختصاص نیافته</Chip>
                    )}
                    <span className="ms-auto">به‌روز {faRelative(p.updatedAt)}</span>
                  </div>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
