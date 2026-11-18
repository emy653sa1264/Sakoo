import { useQuery } from '@tanstack/react-query';
import { Search, SearchX } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router';
import { EmptyState } from '@/components/common/EmptyState';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { DAY_NAMES, fetchSpaces, spaceKeys } from '@/features/spaces/api';
import { faNum } from '@/lib/format';
import { useDisciplines } from '@/lib/queries';
import { normalizeSearch } from '@/lib/search';
import { cn } from '@/lib/utils';
import OffersStrip from './OffersStrip';
import { SpaceCardView, useSportName, WRAP } from './parts';

const selectClass = 'h-12 rounded-control border border-line bg-white px-3.5 text-[14px] text-ink outline-none focus:border-primary focus:ring-3 focus:ring-primary/20';
const chip = (active: boolean) =>
  cn('h-10 shrink-0 rounded-pill border px-4 text-[13px] font-bold', active ? 'border-primary bg-primary text-white' : 'border-line bg-white text-ink-2 hover:bg-surface');
const PRICE_STEPS = [200_000, 500_000, 1_000_000];

/** /spaces — marketplace (design 01): filter row, sport chips, card grid. plus the «پیشنهادهای ویژه» strip. */
export default function SpacesPage() {
  const [params, setParams] = useSearchParams();
  const q = params.get('q') ?? '';
  const sportId = params.get('sportId') ?? undefined;
  const day = params.get('day') ?? undefined;
  const maxPrice = params.get('maxPrice') ?? undefined;
  const page = Number(params.get('page') ?? 1) || 1;
  const [text, setText] = useState(q);
  const query = { q: q || undefined, sportId, day: day === undefined ? undefined : Number(day), maxPrice: maxPrice ? Number(maxPrice) : undefined, page, pageSize: 12 };
  const list = useQuery({ queryKey: spaceKeys.list(query), queryFn: () => fetchSpaces(query), placeholderData: (p) => p });
  const sports = useDisciplines();
  const sportName = useSportName();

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
  const pages = Math.max(1, Math.ceil(total / 12));
  return (
    <div className={cn(WRAP, 'py-8 sm:py-10')}>
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <h1 className="text-[26px] leading-tight font-extrabold text-ink sm:text-h1">فضای تمرین مناسبت را پیدا کن</h1>
          <p className="mt-1 text-sm text-ink-2">فضای خالی باشگاه‌ها و مربیان را بر اساس رشته، ساعت و قیمت جستجو کنید.</p>
        </div>
        {list.data && <p className="text-[13px] text-ink-2">{faNum(total)} فضای منتشرشده</p>}
      </div>

      <div className="mt-6 grid gap-3 rounded-card bg-surface p-3 sm:grid-cols-[1fr_auto_auto] sm:p-4">
        <label className="relative flex h-12 items-center rounded-control border border-line bg-white focus-within:border-primary focus-within:ring-3 focus-within:ring-primary/20">
          <Search className="pointer-events-none absolute start-3.5 size-4 text-ink-2" aria-hidden="true" />
          <input
            type="search"
            aria-label="جستجوی فضا"
            placeholder="جستجوی نام فضا یا باشگاه…"
            maxLength={80}
            value={text}
            onChange={(e) => setText(e.target.value)}
            className="h-full w-full bg-transparent ps-10 pe-3 text-sm text-ink outline-none placeholder:text-ink-2/70"
          />
        </label>
        <select aria-label="روز هفته" className={selectClass} value={day ?? ''} onChange={(e) => update({ day: e.target.value || undefined })}>
          <option value="">روز: همه</option>
          {DAY_NAMES.map((d, i) => (
            <option key={d} value={i}>{d}</option>
          ))}
        </select>
        <select aria-label="سقف قیمت" className={selectClass} value={maxPrice ?? ''} onChange={(e) => update({ maxPrice: e.target.value || undefined })}>
          <option value="">قیمت: همه</option>
          {PRICE_STEPS.map((p) => (
            <option key={p} value={p}>تا {faNum(p.toLocaleString('en-US').replace(/,/g, '٬'))} تومان</option>
          ))}
        </select>
        <div role="group" aria-label="رشته" className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1 sm:col-span-3">
          <button type="button" aria-pressed={!sportId} className={chip(!sportId)} onClick={() => update({ sportId: undefined })}>همه</button>
          {(sports.data ?? []).slice(0, 12).map((s) => (
            <button key={s.id} type="button" aria-pressed={sportId === s.id} className={chip(sportId === s.id)} onClick={() => update({ sportId: s.id })}>
              {s.name}
            </button>
          ))}
        </div>
      </div>

      <OffersStrip sportId={sportId} sportName={sportName} />

      <h2 className="mt-8 text-lg font-extrabold text-ink">همه فضاهای تمرینی</h2>
      {list.isLoading ? (
        <ul className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {[0, 1, 2, 3].map((i) => (
            <li key={i}><Skeleton className="h-60 rounded-[20px]" /></li>
          ))}
        </ul>
      ) : list.isError ? (
        <p className="mt-4 text-sm text-danger">{(list.error as Error).message}</p>
      ) : list.data && list.data.items.length === 0 ? (
        <EmptyState className="mt-4 bg-white" icon={SearchX} title="فضایی پیدا نشد" description="رشته یا عبارت جستجو را تغییر دهید." />
      ) : (
        <ul className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {list.data?.items.map((s) => (
            <li key={s.id}><SpaceCardView s={s} sportName={sportName(s.sportId)} /></li>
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
