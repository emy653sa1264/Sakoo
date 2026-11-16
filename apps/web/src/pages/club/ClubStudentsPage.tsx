import { useQuery } from '@tanstack/react-query';
import { Search, Users } from 'lucide-react';
import { useEffect, useState } from 'react';
import { FormAlert } from '@/components/auth/fields';
import { EmptyState } from '@/components/common/EmptyState';
import { Skeleton } from '@/components/ui/skeleton';
import { fetchClubStudents, sportKeys, useClubCoaches } from '@/features/sport-clubs/api';
import { isNoProfile, NoClubProfile } from '@/features/sport-clubs/NoClubProfile';
import { Initials } from '@/pages/admin/components/RegistrationQueue';
import { faDate, faInt } from '@/lib/format';
import { normalizeSearch } from '@/lib/search';

/** `/club/students` — students of the club's active coaches (derived server-side), filter by coach and name. */
export default function ClubStudentsPage() {
  const coaches = useClubCoaches();
  const [coachId, setCoachId] = useState('');
  const [text, setText] = useState('');
  const [q, setQ] = useState('');
  useEffect(() => {
    const t = setTimeout(() => setQ(normalizeSearch(text).trim()), 300);
    return () => clearTimeout(t);
  }, [text]);
  const params = { ...(coachId ? { coachId } : {}), ...(q ? { q } : {}) };
  const students = useQuery({ queryKey: sportKeys.students(params), queryFn: () => fetchClubStudents(params), placeholderData: (p) => p });

  if (isNoProfile(students.error) || isNoProfile(coaches.error)) {
    return (
      <div className="space-y-5">
        <h1 className="text-[26px] leading-tight font-extrabold text-ink sm:text-h1">هنرجویان</h1>
        <NoClubProfile />
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-[26px] leading-tight font-extrabold text-ink sm:text-h1">هنرجویان</h1>
        {students.data && <p className="mt-1 text-sm text-ink-2">{`${faInt(students.data.length)} هنرجو`}</p>}
      </div>
      <section className="rounded-card border border-line/70 bg-white shadow-card">
        <div className="flex flex-col gap-3 border-b border-line p-4 sm:flex-row sm:items-center sm:px-5">
          <label className="relative flex h-11 flex-1 items-center rounded-control border border-line bg-white focus-within:border-primary focus-within:ring-3 focus-within:ring-primary/20">
            <Search className="pointer-events-none absolute start-3.5 size-4 text-ink-2" aria-hidden="true" />
            <input
              type="search"
              aria-label="جستجوی هنرجو"
              placeholder="نام هنرجو"
              maxLength={60}
              value={text}
              onChange={(e) => setText(e.target.value)}
              className="h-full w-full bg-transparent ps-10 pe-3 text-sm text-ink outline-none"
            />
          </label>
          <label className="flex items-center gap-2 text-sm font-semibold text-ink">
            <span>مربی</span>
            <select
              aria-label="مربی"
              value={coachId}
              onChange={(e) => setCoachId(e.target.value)}
              className="h-11 min-w-0 flex-1 rounded-control border border-line bg-white px-3 text-sm outline-none focus:border-primary sm:w-48"
            >
              <option value="">همه</option>
              {coaches.data
                ?.filter((c) => c.status === 'active')
                .map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
            </select>
          </label>
        </div>
        {students.isLoading ? (
          <Skeleton className="m-5 h-16 rounded-card" />
        ) : students.error ? (
          <FormAlert className="m-5">{students.error.message}</FormAlert>
        ) : !students.data?.length ? (
          <EmptyState
            className="m-5"
            icon={Users}
            title={q || coachId ? 'هنرجویی با این مشخصات پیدا نشد' : 'هنوز هنرجویی ندارید'}
            description={q || coachId ? undefined : 'هنرجویان مربیانی که دعوت شما را پذیرفته‌اند اینجا نمایش داده می‌شوند.'}
          />
        ) : (
          <ul className="divide-y divide-line">
            {students.data.map((s) => (
              <li key={`${s.id}:${s.coachId}`} className="flex items-center gap-3 px-4 py-3.5 sm:px-5">
                <Initials id={s.id} name={s.name} />
                <div className="min-w-0 flex-1">
                  <p className="truncate font-bold text-ink">{s.name}</p>
                  <p className="mt-0.5 truncate text-[13px] text-ink-2">{`مربی: ${s.coachName}`}</p>
                </div>
                {s.since && <span className="shrink-0 text-[13px] text-ink-2">{`از ${faDate(s.since)}`}</span>}
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
