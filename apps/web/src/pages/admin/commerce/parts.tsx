import { keepPreviousData, useInfiniteQuery, type InfiniteData, type QueryKey } from '@tanstack/react-query';
import { ChevronDown, ImageOff, Loader2, Search } from 'lucide-react';
import { useEffect, useState, type ReactNode } from 'react';
import { useSearchParams } from 'react-router';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { useFileBlob } from '@/features/admin/useFileBlob';
import type { Page } from '@/features/commerce/api';
import { faInt } from '@/lib/format';
import { normalizeSearch } from '@/lib/search';
import { cn } from '@/lib/utils';

/** Underlined tabs kept in `?tab=` (board 06 queue tabs). */
export function useTab<T extends string>(tabs: readonly T[], fallback: T): [T, (t: T) => void] {
  const [params, setParams] = useSearchParams();
  const raw = params.get('tab') as T | null;
  const tab = raw && tabs.includes(raw) ? raw : fallback;
  const set = (t: T) => {
    const next = new URLSearchParams(params);
    next.set('tab', t);
    setParams(next, { replace: true });
  };
  return [tab, set];
}

export function TabBar<T extends string>({ tabs, value, onChange, label }: { tabs: { v: T; label: string; count?: number }[]; value: T; onChange: (t: T) => void; label: string }) {
  return (
    <div role="tablist" aria-label={label} className="-mx-4 flex gap-1 overflow-x-auto border-b border-line px-4 sm:mx-0 sm:px-0">
      {tabs.map((t) => (
        <button
          key={t.v}
          role="tab"
          type="button"
          aria-selected={value === t.v}
          onClick={() => onChange(t.v)}
          className={cn(
            '-mb-px h-11 shrink-0 border-b-2 px-3 text-sm font-bold whitespace-nowrap',
            value === t.v ? 'border-primary text-primary' : 'border-transparent text-ink-2 hover:text-ink',
          )}
        >
          {t.label}
        </button>
      ))}
    </div>
  );
}

/** Pill-shaped native select (same pattern as the registrations queue filters). */
export function FilterSelect({ label, value, onChange, options, allLabel = 'همه' }: { label: string; value: string; onChange: (v: string) => void; options: { v: string; label: string }[]; allLabel?: string }) {
  return (
    <select
      aria-label={label}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      className="h-10 max-w-full rounded-pill border border-line bg-white px-3 text-[13px] font-semibold text-ink"
    >
      <option value="">
        {label}: {allLabel}
      </option>
      {options.map((o) => (
        <option key={o.v} value={o.v}>
          {o.label}
        </option>
      ))}
    </select>
  );
}

export function AdminSearch({ value, onChange, label, placeholder }: { value: string; onChange: (q: string) => void; label: string; placeholder: string }) {
  const [text, setText] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => {
      const q = normalizeSearch(text).trim();
      if (q !== value) onChange(q);
    }, 350);
    return () => clearTimeout(t);
  }, [text, value, onChange]);
  return (
    <label className="relative flex h-11 w-full items-center rounded-control border border-line bg-white focus-within:border-primary focus-within:ring-3 focus-within:ring-primary/20 sm:w-[280px]">
      <Search className="pointer-events-none absolute start-3.5 size-4 text-ink-2" aria-hidden="true" />
      <input
        type="search"
        aria-label={label}
        placeholder={placeholder}
        maxLength={60}
        value={text}
        onChange={(e) => setText(e.target.value)}
        className="h-full w-full bg-transparent ps-10 pe-3 text-sm text-ink outline-none placeholder:text-ink-2/70"
      />
    </label>
  );
}

/**
 * Table that collapses to stacked cards below md (no horizontal page scroll at 360px).
 * Cells may carry `data-label` to show a caption on phones.
 */
export const tableCls =
  'w-full text-sm [&_th]:px-4 [&_th]:py-3 [&_th]:text-start [&_th]:text-xs [&_th]:font-semibold [&_th]:text-ink-2 [&_td]:px-4 [&_td]:py-3 [&_td]:align-middle max-md:[&_thead]:hidden max-md:[&_tr]:flex max-md:[&_tr]:flex-wrap max-md:[&_tr]:items-center max-md:[&_tr]:gap-x-3 max-md:[&_tr]:gap-y-1 max-md:[&_tr]:py-3 max-md:[&_td]:p-0 max-md:[&_td]:px-4';

export function AdminCard({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cn('overflow-hidden rounded-card border border-line/70 bg-white', className)}>{children}</div>;
}

export function ConfirmDialog({
  open,
  onOpenChange,
  title,
  description,
  confirmLabel,
  danger,
  busy,
  disabled,
  error,
  onConfirm,
  children,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  title: string;
  description?: string;
  confirmLabel: string;
  danger?: boolean;
  busy?: boolean;
  disabled?: boolean;
  error?: string;
  onConfirm: () => void;
  children?: ReactNode;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="text-lg font-extrabold text-ink">{title}</DialogTitle>
          {description && <DialogDescription className="text-ink-2">{description}</DialogDescription>}
        </DialogHeader>
        {children}
        {error && (
          <p role="alert" className="text-[13px] text-danger">
            {error}
          </p>
        )}
        <DialogFooter className="bg-surface">
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            انصراف
          </Button>
          <Button variant={danger ? 'destructive' : 'default'} onClick={onConfirm} disabled={busy || disabled}>
            {busy && <Loader2 className="animate-spin" aria-hidden="true" />}
            {confirmLabel}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** Admin-side thumbnail of an uploaded image (bearer blob). */
export function Thumb({ fileId, className }: { fileId?: string; className?: string }) {
  const { url } = useFileBlob(fileId);
  return (
    <span className={cn('grid shrink-0 place-items-center overflow-hidden rounded-control bg-surface text-ink-2', className ?? 'size-12')}>
      {url ? <img src={url} alt="" className="size-full object-cover" /> : <ImageOff className="size-4" aria-hidden="true" />}
    </span>
  );
}

export const errText = (e: unknown) => (e instanceof Error ? e.message : 'خطای غیرمنتظره‌ای رخ داد.');

/**
 * An admin list that loads page after page («نمایش بیشتر»). `data` is the rows loaded so far plus the server total,
 * so callers keep the `q.data.items` shape they had with a single-page `useQuery`.
 */
export function usePagedList<P extends Page<unknown>>(queryKey: QueryKey, fetchPage: (page: number) => Promise<P>, enabled = true) {
  type Item = P extends Page<infer T> ? T : never;
  const q = useInfiniteQuery<P, Error, InfiniteData<P, number>, QueryKey, number>({
    queryKey,
    queryFn: ({ pageParam }) => fetchPage(pageParam),
    initialPageParam: 1,
    getNextPageParam: (last) => (last.page && last.limit && last.page * last.limit < last.total ? last.page + 1 : undefined),
    placeholderData: keepPreviousData,
    enabled,
  });
  const data = q.data ? { items: q.data.pages.flatMap((p) => p.items as Item[]), total: q.data.pages[0]?.total ?? 0, first: q.data.pages[0] } : undefined;
  return { ...q, data };
}

export function LoadMore({ list, className }: { list: { hasNextPage: boolean; isFetchingNextPage: boolean; fetchNextPage: () => unknown; data?: { items: unknown[]; total: number } }; className?: string }) {
  if (!list.hasNextPage || !list.data) return null;
  return (
    <div className={cn('flex justify-center border-t border-line p-3', className)}>
      <Button variant="outline" size="sm" disabled={list.isFetchingNextPage} onClick={() => list.fetchNextPage()}>
        {list.isFetchingNextPage ? <Loader2 className="animate-spin" aria-hidden="true" /> : <ChevronDown aria-hidden="true" />}
        نمایش بیشتر
        <span className="text-ink-2">
          ({faInt(list.data.items.length)} از {faInt(list.data.total)})
        </span>
      </Button>
    </div>
  );
}
