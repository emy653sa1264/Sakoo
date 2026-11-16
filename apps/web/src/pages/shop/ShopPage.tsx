import { useQuery } from '@tanstack/react-query';
import { PackageSearch, Search } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router';
import { EmptyState } from '@/components/common/EmptyState';
import { Skeleton } from '@/components/ui/skeleton';
import { commerceKeys, fetchProducts } from '@/features/commerce/api';
import { normalizeSearch } from '@/lib/search';
import { cn } from '@/lib/utils';
import { ProductCard, ShopBar, WRAP } from './parts';

/** Pill-row of categories (all + each). */
export function CategoryChips({ categories, value, onChange, label }: { categories: string[]; value?: string; onChange: (c?: string) => void; label: string }) {
  if (!categories.length) return null;
  const chip = (active: boolean) =>
    cn('h-9 shrink-0 rounded-pill border px-4 text-[13px] font-bold', active ? 'border-primary bg-primary-50 text-primary' : 'border-line bg-white text-ink-2 hover:bg-surface');
  return (
    <div role="group" aria-label={label} className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 sm:mx-0 sm:flex-wrap sm:px-0">
      <button type="button" aria-pressed={!value} className={chip(!value)} onClick={() => onChange(undefined)}>
        همه
      </button>
      {categories.map((c) => (
        <button key={c} type="button" aria-pressed={value === c} className={chip(value === c)} onClick={() => onChange(c)}>
          {c}
        </button>
      ))}
    </div>
  );
}

export function SearchField({ value, onChange, label, placeholder }: { value: string; onChange: (q: string) => void; label: string; placeholder: string }) {
  const [text, setText] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => normalizeSearch(text).trim() !== value && onChange(normalizeSearch(text).trim()), 350);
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

/** /shop — board 02 shop section, full catalogue (Jp.txt «product cards, categories»). */
export default function ShopPage() {
  const [params, setParams] = useSearchParams();
  const category = params.get('category') ?? undefined;
  const q = params.get('q') ?? '';
  const filter = { q: q || undefined, category };
  const list = useQuery({ queryKey: commerceKeys.products(filter), queryFn: () => fetchProducts(filter), placeholderData: (p) => p });
  const update = (patch: Record<string, string | undefined>) => {
    const next = new URLSearchParams(params);
    for (const [k, v] of Object.entries(patch)) (v ? next.set(k, v) : next.delete(k));
    setParams(next, { replace: true });
  };

  return (
    <div className={cn(WRAP, 'py-8 sm:py-12')}>
      <ShopBar title="فروشگاه سِکو" subtitle="تجهیزات استاندارد، با ارسال به سراسر ایران." />
      <div className="mt-6 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <CategoryChips label="دسته‌بندی محصولات" categories={list.data?.categories ?? []} value={category} onChange={(c) => update({ category: c })} />
        <SearchField label="جستجوی محصول" placeholder="نام محصول" value={q} onChange={(v) => update({ q: v || undefined })} />
      </div>
      {list.isLoading ? (
        <ul className="mt-8 grid grid-cols-2 gap-4 lg:grid-cols-4">
          {[0, 1, 2, 3].map((i) => (
            <li key={i}>
              <Skeleton className="aspect-[1.6] rounded-[20px]" />
              <Skeleton className="mt-3 h-4 w-3/4" />
            </li>
          ))}
        </ul>
      ) : list.isError ? (
        <p className="mt-8 text-sm text-danger">{(list.error as Error).message}</p>
      ) : list.data && list.data.items.length === 0 ? (
        <EmptyState className="mt-8 bg-white" icon={PackageSearch} title="محصولی پیدا نشد" description="دسته یا عبارت جستجو را تغییر دهید." />
      ) : (
        <ul className="mt-8 grid grid-cols-2 gap-x-4 gap-y-8 lg:grid-cols-4">
          {list.data?.items.map((p) => (
            <li key={p.id}>
              <ProductCard p={p} />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
