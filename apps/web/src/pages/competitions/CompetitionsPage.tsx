import { CompetitionStatusLabels } from '@seko/shared';
import { useQuery } from '@tanstack/react-query';
import { Search, SearchX, Trophy } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { EmptyState } from '@/components/common/EmptyState';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { compKeys, fetchCompetitions, type CompetitionStatus } from '@/features/competitions/api';
import { useAuth } from '@/lib/auth';
import { faNum } from '@/lib/format';
import { useCities, useDisciplines, useProvinces } from '@/lib/queries';
import { normalizeSearch } from '@/lib/search';
import { cn } from '@/lib/utils';
import { chip, CompetitionCardView, selectClass, useSportName, WRAP } from './parts';

const STATUSES: CompetitionStatus[] = ['registration_open', 'registration_closed', 'in_progress', 'finished'];
const PAGE_SIZE = 12;

/** /competitions — public list (design 07): search, sport / city / status filters, cards. */
export default function CompetitionsPage() {
  const [params, setParams] = useSearchParams();
  const { user } = useAuth();
  const q = params.get('q') ?? '';
  const sportId = params.get('sportId') ?? undefined;
  const provinceId = params.get('provinceId') ?? undefined;
  const cityId = params.get('cityId') ?? undefined;
  const status = (params.get('status') as CompetitionStatus | null) ?? undefined;
  const page = Number(params.get('page') ?? 1) || 1;
  const [text, setText] = useState(q);
  const query = { q: q || undefined, sportId, cityId, status, page, pageSize: PAGE_SIZE };
  const list = useQuery({ queryKey: compKeys.list(query), queryFn: () => fetchCompetitions(query), placeholderData: (p) => p });
  const sports = useDisciplines();
  const sportName = useSportName();
  const provinces = useProvinces();
  const cities = useCities(provinceId);

  const update = (patch: Record<string, string | undefined>) => {
    const next = new URLSearchParams(params);
    for (const [k, v] of Object.entries(patch)) (v ? next.set(k, v) : next.delete(k));
    if (!('page' in patch)) next.delete('page');
    setParams(next, { replace: true });
  };
  useEffect(() => {
    const t = setTimeout(() => {
      const v = normalizeSearch(text).trim();
      if (v !== q) update({ q: v || undefined });
    }, 350);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [text]);

  const total = list.data?.total ?? 0;
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  return (
    <div className={cn(WRAP, 'py-8 sm:py-10')}>
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <h1 className="text-[26px] leading-tight font-extrabold text-ink sm:text-h1">مسابقات</h1>
          <p className="mt-1 text-sm text-ink-2">مسابقه‌های رشته‌های ورزشی را ببینید، ثبت‌نام کنید و کارت دیجیتال ورزشکار بگیرید.</p>
        </div>
        {user && (
          <div className="flex flex-wrap gap-2">
            <Button asChild variant="outline" size="sm"><Link to="/competitions/my">ثبت‌نام‌های من</Link></Button>
            <Button asChild variant="outline" size="sm"><Link to="/competitions/cards">کارت‌های من</Link></Button>
            <Button asChild variant="outline" size="sm"><Link to="/competitions/refereeing">داوری من</Link></Button>
          </div>
        )}
      </div>

      <div className="mt-6 grid gap-3 rounded-card bg-surface p-3 sm:grid-cols-2 sm:p-4 lg:grid-cols-[1fr_auto_auto]">
        <label className="relative flex h-12 items-center rounded-control border border-line bg-white focus-within:border-primary focus-within:ring-3 focus-within:ring-primary/20 sm:col-span-2 lg:col-span-1">
          <Search className="pointer-events-none absolute start-3.5 size-4 text-ink-2" aria-hidden="true" />
          <input type="search" aria-label="جستجوی مسابقه" placeholder="جستجوی نام مسابقه…" maxLength={80} value={text} onChange={(e) => setText(e.target.value)} className="h-full w-full bg-transparent ps-10 pe-3 text-sm text-ink outline-none placeholder:text-ink-2/70" />
        </label>
        <select aria-label="استان" className={selectClass} value={provinceId ?? ''} onChange={(e) => update({ provinceId: e.target.value || undefined, cityId: undefined })}>
          <option value="">استان: همه</option>
          {(provinces.data ?? []).map((p) => (
            <option key={p.id} value={p.id}>{p.name}</option>
          ))}
        </select>
        <select aria-label="شهر" className={selectClass} value={cityId ?? ''} disabled={!provinceId} onChange={(e) => update({ cityId: e.target.value || undefined })}>
          <option value="">شهر: همه</option>
          {(cities.data ?? []).map((c) => (
            <option key={c.id} value={c.id}>{c.name}</option>
          ))}
        </select>
        <div role="group" aria-label="وضعیت" className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1 sm:col-span-2 lg:col-span-3">
          <button type="button" aria-pressed={!status} className={chip(!status)} onClick={() => update({ status: undefined })}>همه</button>
          {STATUSES.map((s) => (
            <button key={s} type="button" aria-pressed={status === s} className={chip(status === s)} onClick={() => update({ status: s })}>
              {CompetitionStatusLabels[s]}
            </button>
          ))}
        </div>
        <div role="group" aria-label="رشته" className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1 sm:col-span-2 lg:col-span-3">
          <button type="button" aria-pressed={!sportId} className={chip(!sportId)} onClick={() => update({ sportId: undefined })}>همهٔ رشته‌ها</button>
          {(sports.data ?? []).slice(0, 12).map((s) => (
            <button key={s.id} type="button" aria-pressed={sportId === s.id} className={chip(sportId === s.id)} onClick={() => update({ sportId: s.id })}>
              {s.name}
            </button>
          ))}
        </div>
      </div>

      <h2 className="mt-8 flex items-center gap-2 text-lg font-extrabold text-ink">
        <Trophy className="size-5" aria-hidden="true" />
        همهٔ مسابقات
        {list.data && <span className="text-[13px] font-normal text-ink-2">({faNum(total)})</span>}
      </h2>
      {list.isLoading ? (
        <ul className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {[0, 1, 2, 3].map((i) => (
            <li key={i}><Skeleton className="h-60 rounded-[20px]" /></li>
          ))}
        </ul>
      ) : list.isError ? (
        <p className="mt-4 text-sm text-danger">{(list.error as Error).message}</p>
      ) : list.data && list.data.items.length === 0 ? (
        <EmptyState className="mt-4 bg-white" icon={SearchX} title="مسابقه‌ای پیدا نشد" description="فیلترها یا عبارت جستجو را تغییر دهید." />
      ) : (
        <ul className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {list.data?.items.map((c) => (
            <li key={c.id}><CompetitionCardView c={c} sportName={sportName(c.sportId)} /></li>
          ))}
        </ul>
      )}
      {pages > 1 && (
        <nav aria-label="صفحه‌بندی" className="mt-6 flex items-center justify-center gap-3">
          <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => update({ page: String(page - 1) })}>قبلی</Button>
          <span className="text-sm text-ink-2">{faNum(page)} از {faNum(pages)}</span>
          <Button variant="outline" size="sm" disabled={page >= pages} onClick={() => update({ page: String(page + 1) })}>بعدی</Button>
        </nav>
      )}
    </div>
  );
}
