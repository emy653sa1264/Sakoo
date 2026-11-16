import { useQuery } from '@tanstack/react-query';
import { FileSearch } from 'lucide-react';
import { Link, useSearchParams } from 'react-router';
import { EmptyState } from '@/components/common/EmptyState';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { commerceKeys, fetchPosts, type PostSummaryDto } from '@/features/commerce/api';
import { StoredImage } from '@/features/commerce/ui';
import { faDate, faNum } from '@/lib/format';
import { cn } from '@/lib/utils';
import { WRAP } from '../shop/parts';
import { CategoryChips, SearchField } from '../shop/ShopPage';

function PostCard({ p, wide }: { p: PostSummaryDto; wide?: boolean }) {
  return (
    <Link to={`/blog/${encodeURIComponent(p.slug)}`} className="group block">
      <StoredImage fileId={p.coverFileId} seed={p.category + p.slug} alt="" className={cn('rounded-[20px]', wide ? 'aspect-[1.75] md:aspect-[2.1]' : 'aspect-[1.75]')}>
        <span className="absolute top-3 end-3 z-10 rounded-pill bg-white px-2.5 py-0.5 text-xs font-bold text-primary">{p.category}</span>
      </StoredImage>
      <h2 className={cn('mt-4 leading-7 font-extrabold text-ink group-hover:text-primary', wide ? 'text-xl' : 'text-[17px]')}>{p.title}</h2>
      {p.excerpt && <p className="mt-1.5 line-clamp-2 text-sm text-ink-2">{p.excerpt}</p>}
      {p.publishedAt && <p className="mt-2 text-xs text-ink-2">{faDate(p.publishedAt)}</p>}
    </Link>
  );
}

/** /blog — editorial list with categories and search (Jp.txt «blog»). */
export default function BlogPage() {
  const [params, setParams] = useSearchParams();
  const category = params.get('category') ?? undefined;
  const q = params.get('q') ?? '';
  const page = Math.max(1, Number(params.get('page')) || 1);
  const filter = { q: q || undefined, category, page };
  const list = useQuery({ queryKey: commerceKeys.posts(filter), queryFn: () => fetchPosts(filter), placeholderData: (p) => p });
  const update = (patch: Record<string, string | undefined>) => {
    const next = new URLSearchParams(params);
    for (const [k, v] of Object.entries(patch)) (v ? next.set(k, v) : next.delete(k));
    if (!('page' in patch)) next.delete('page');
    setParams(next, { replace: true });
  };
  const items = list.data?.items ?? [];
  const pages = list.data ? Math.ceil(list.data.total / list.data.limit) : 1;

  return (
    <div className={cn(WRAP, 'py-8 sm:py-12')}>
      <h1 className="text-[26px] leading-tight font-extrabold text-ink sm:text-h1">بلاگ سِکو</h1>
      <p className="mt-1 text-sm text-ink-2">آموزش، سلامت ورزشی و اخبار سکو.</p>
      <div className="mt-6 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <CategoryChips label="دسته‌بندی مطالب" categories={list.data?.categories ?? []} value={category} onChange={(c) => update({ category: c })} />
        <SearchField label="جستجوی مطلب" placeholder="عنوان مطلب" value={q} onChange={(v) => update({ q: v || undefined })} />
      </div>
      {list.isLoading ? (
        <div className="mt-8 grid gap-6 md:grid-cols-3">
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="aspect-[1.75] rounded-[20px]" />
          ))}
        </div>
      ) : list.isError ? (
        <p className="mt-8 text-sm text-danger">{(list.error as Error).message}</p>
      ) : items.length === 0 ? (
        <EmptyState className="mt-8 bg-white" icon={FileSearch} title="مطلبی پیدا نشد" description="دسته یا عبارت جستجو را تغییر دهید." />
      ) : (
        <>
          <ul className="mt-8 grid gap-x-6 gap-y-10 md:grid-cols-3">
            {items.map((p, i) => (
              <li key={p.id} className={cn(i === 0 && page === 1 && 'md:col-span-2')}>
                <PostCard p={p} wide={i === 0 && page === 1} />
              </li>
            ))}
          </ul>
          {pages > 1 && (
            <nav aria-label="صفحه‌بندی" className="mt-10 flex items-center justify-center gap-3">
              <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => update({ page: String(page - 1) })}>
                قبلی
              </Button>
              <span className="text-sm text-ink-2">
                صفحهٔ {faNum(page)} از {faNum(pages)}
              </span>
              <Button variant="outline" size="sm" disabled={page >= pages} onClick={() => update({ page: String(page + 1) })}>
                بعدی
              </Button>
            </nav>
          )}
        </>
      )}
    </div>
  );
}
