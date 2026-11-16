import { normalizePersianText } from '@seko/shared';
import { useQuery } from '@tanstack/react-query';
import { ChevronLeft, Search, UserRoundSearch, Users } from 'lucide-react';
import { Link, useSearchParams } from 'react-router';
import { EmptyState } from '@/components/common/EmptyState';
import { coachKeys, fetchStudents, type StudentRow } from '@/features/coach/api';
import { LoadError, Loading, PageHeader, PersonAvatar } from '@/features/coach/ui';
import { faInt, faPercent } from '@/lib/format';
import { cn } from '@/lib/utils';

const matches = (s: StudentRow, needle: string) =>
  !needle || normalizePersianText(`${s.name} ${s.classes.map((c) => c.title).join(' ')}`).includes(needle);

/** «شاگردان»: the coach's roster with belt, classes and attendance rate. */
export default function StudentsPage() {
  const [params, setParams] = useSearchParams();
  const query = params.get('q') ?? '';
  const q = useQuery({ queryKey: coachKeys.students(), queryFn: fetchStudents });
  const needle = normalizePersianText(query);
  const rows = (q.data ?? []).filter((s) => matches(s, needle));

  return (
    <div>
      <PageHeader title="شاگردان" subtitle={q.data ? `${faInt(q.data.length)} شاگرد با کد مربی شما` : undefined} />
      <div className="relative mb-4 max-w-md">
        <Search className="pointer-events-none absolute start-3.5 top-1/2 size-[18px] -translate-y-1/2 text-ink-2/70" aria-hidden="true" />
        <input
          type="search"
          aria-label="جستجوی شاگرد"
          placeholder="نام شاگرد یا کلاس"
          value={query}
          onChange={(e) => setParams(e.target.value ? { q: e.target.value } : {}, { replace: true })}
          className="h-12 w-full rounded-control border border-line bg-white ps-11 pe-4 text-sm text-ink outline-none placeholder:text-ink-2/60 focus-visible:border-primary"
        />
      </div>
      {q.isLoading ? (
        <Loading />
      ) : q.isError ? (
        <LoadError error={q.error} />
      ) : !q.data?.length ? (
        <EmptyState
          icon={Users}
          className="bg-white"
          title="هنوز شاگردی ندارید"
          description="هنرجوها هنگام ثبت‌نام کد مربی شما را وارد می‌کنند و پس از تأیید سکو اینجا نمایش داده می‌شوند."
        />
      ) : rows.length === 0 ? (
        <EmptyState icon={UserRoundSearch} className="bg-white" title="شاگردی با این مشخصات پیدا نشد" />
      ) : (
        <ul className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
          {rows.map((s) => {
            const rate = s.attendanceRate;
            return (
              <li key={s.id}>
                <Link
                  to={`/coach/students/${s.id}`}
                  className="flex items-center gap-3 rounded-card border border-line/70 bg-white p-4 shadow-card hover:shadow-md"
                >
                  <PersonAvatar id={s.id} name={s.name} size={46} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[15px] font-bold text-ink">{s.name}</span>
                    <span className="block truncate text-caption font-normal text-ink-2">
                      {[s.belt ? `کمربند ${s.belt}` : null, s.level].filter(Boolean).join(' · ') || 'کمربند ثبت نشده'}
                    </span>
                    <span className="mt-0.5 block truncate text-caption font-normal text-ink-2/80">
                      {s.classes.length ? s.classes.map((c) => c.title).join('، ') : 'بدون کلاس'}
                    </span>
                  </span>
                  <span className="shrink-0 text-center">
                    <span
                      className={cn(
                        'block text-[15px] font-extrabold',
                        rate === null ? 'text-ink-2' : rate >= 85 ? 'text-success' : rate >= 70 ? 'text-ink' : 'text-danger',
                      )}
                    >
                      {rate === null ? '—' : faPercent(rate)}
                    </span>
                    <span className="block text-[11px] text-ink-2">حضور</span>
                  </span>
                  <ChevronLeft className="size-4 shrink-0 text-ink-2" aria-hidden="true" />
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
