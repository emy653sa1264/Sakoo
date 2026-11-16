import { useQuery } from '@tanstack/react-query';
import { ArrowLeft, MapPin, Network, Search } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { FormAlert } from '@/components/auth/fields';
import { EmptyState } from '@/components/common/EmptyState';
import { Skeleton } from '@/components/ui/skeleton';
import { fetchOrgClubs, fetchOrgSummary, sportKeys } from '@/features/sport-clubs/api';
import { faInt } from '@/lib/format';
import { useCities } from '@/lib/queries';
import { normalizeSearch } from '@/lib/search';

/** `/org/clubs` — clubs in the organization's province, with search and city filter. */
export default function OrgClubsPage() {
  const summary = useQuery({ queryKey: sportKeys.orgSummary, queryFn: fetchOrgSummary });
  const cities = useCities(summary.data?.provinceId);
  const [cityId, setCityId] = useState('');
  const [text, setText] = useState('');
  const [q, setQ] = useState('');
  useEffect(() => {
    const t = setTimeout(() => setQ(normalizeSearch(text).trim()), 300);
    return () => clearTimeout(t);
  }, [text]);
  const params = { ...(cityId ? { cityId } : {}), ...(q ? { q } : {}) };
  const clubs = useQuery({ queryKey: sportKeys.orgClubs(params), queryFn: () => fetchOrgClubs(params), placeholderData: (p) => p });

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-[26px] leading-tight font-extrabold text-ink sm:text-h1">باشگاه‌ها</h1>
        {summary.data && <p className="mt-1 text-sm text-ink-2">{`باشگاه‌های استان ${summary.data.provinceName}`}</p>}
      </div>
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <label className="relative flex h-11 flex-1 items-center rounded-control border border-line bg-white focus-within:border-primary focus-within:ring-3 focus-within:ring-primary/20">
          <Search className="pointer-events-none absolute start-3.5 size-4 text-ink-2" aria-hidden="true" />
          <input
            type="search"
            aria-label="جستجوی باشگاه"
            placeholder="نام باشگاه"
            maxLength={60}
            value={text}
            onChange={(e) => setText(e.target.value)}
            className="h-full w-full bg-transparent ps-10 pe-3 text-sm text-ink outline-none"
          />
        </label>
        <label className="flex items-center gap-2 text-sm font-semibold text-ink">
          <span>شهر</span>
          <select
            aria-label="شهر"
            value={cityId}
            onChange={(e) => setCityId(e.target.value)}
            className="h-11 min-w-0 flex-1 rounded-control border border-line bg-white px-3 text-sm outline-none focus:border-primary sm:w-48"
          >
            <option value="">همه</option>
            {cities.data?.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </label>
      </div>

      {clubs.isLoading ? (
        <Skeleton className="h-40 rounded-card" />
      ) : clubs.error ? (
        <FormAlert>{clubs.error.message}</FormAlert>
      ) : !clubs.data?.length ? (
        <EmptyState className="bg-white" icon={Network} title={q || cityId ? 'باشگاهی با این مشخصات پیدا نشد' : 'هنوز باشگاهی در استان ثبت نشده'} />
      ) : (
        <ul className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {clubs.data.map((c) => (
            <li key={c.id}>
              <Link
                to={`/org/clubs/${c.id}`}
                className="group flex h-full flex-col rounded-card border border-line/70 bg-white p-5 shadow-card hover:shadow-lg focus-visible:ring-3 focus-visible:ring-primary/40 focus-visible:outline-none"
              >
                <span className="flex items-start justify-between gap-3">
                  <span className="min-w-0">
                    <span className="block truncate text-base font-extrabold text-ink">{c.name}</span>
                    <span className="mt-1 inline-flex items-center gap-1 text-[13px] text-ink-2">
                      <MapPin className="size-3.5" aria-hidden="true" />
                      {c.cityName ?? c.cityId}
                    </span>
                  </span>
                  <ArrowLeft className="mt-1 size-4 shrink-0 text-ink-2 transition-transform group-hover:-translate-x-0.5" aria-hidden="true" />
                </span>
                <span className="mt-3 flex flex-wrap gap-1.5">
                  {c.disciplines.map((d) => (
                    <span key={d.id} className="rounded-pill bg-surface px-2.5 py-0.5 text-[12px] font-semibold text-ink-2">
                      {d.name}
                    </span>
                  ))}
                </span>
                <span className="mt-auto flex flex-wrap gap-x-4 gap-y-1 pt-4 text-[13px] text-ink-2">
                  <span>{`${faInt(c.coachCount)} مربی`}</span>
                  <span>{`${faInt(c.studentCount)} هنرجو`}</span>
                  {c.managerName && <span>{`مدیر: ${c.managerName}`}</span>}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
