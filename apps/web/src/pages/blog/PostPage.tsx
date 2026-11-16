import { useQuery } from '@tanstack/react-query';
import { FileX } from 'lucide-react';
import { Link, useParams } from 'react-router';
import { EmptyState } from '@/components/common/EmptyState';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { commerceKeys, fetchPost } from '@/features/commerce/api';
import { Markdown, readingMinutes } from '@/features/commerce/markdown';
import { StoredImage } from '@/features/commerce/ui';
import { faDate, faNum } from '@/lib/format';
import { BackLink } from '../shop/ProductPage';

/** /blog/:slug — article page. */
export default function PostPage() {
  const { slug = '' } = useParams();
  const q = useQuery({ queryKey: commerceKeys.post(slug), queryFn: () => fetchPost(slug) });
  const p = q.data;
  return (
    <article className="mx-auto w-full max-w-[760px] px-4 py-8 sm:px-6 sm:py-12">
      <BackLink to="/blog" label="بلاگ" />
      {q.isLoading ? (
        <>
          <Skeleton className="h-10 w-3/4" />
          <Skeleton className="mt-6 aspect-[1.9] rounded-[24px]" />
        </>
      ) : !p ? (
        <EmptyState
          className="mt-4 bg-white"
          icon={FileX}
          title="این مطلب پیدا نشد"
          description="ممکن است حذف یا از انتشار خارج شده باشد."
          action={
            <Button asChild variant="outline">
              <Link to="/blog">همهٔ مطالب</Link>
            </Button>
          }
        />
      ) : (
        <>
          <span className="inline-flex rounded-pill bg-primary-50 px-3 py-1 text-xs font-bold text-primary">{p.category}</span>
          <h1 className="mt-3 text-[28px] leading-[1.45] font-extrabold text-ink sm:text-h1">{p.title}</h1>
          <p className="mt-3 flex flex-wrap gap-x-2 text-[13px] text-ink-2">
            {p.publishedAt && (
              <>
                <bdi>{faDate(p.publishedAt)}</bdi>
                <span aria-hidden="true">·</span>
              </>
            )}
            <bdi>{faNum(readingMinutes(p.body))} دقیقه مطالعه</bdi>
          </p>
          <StoredImage fileId={p.coverFileId} seed={p.category + p.slug} alt="" className="mt-6 aspect-[1.9] rounded-[24px]" />
          {p.excerpt && <p className="mt-6 text-lg leading-8 font-semibold text-ink">{p.excerpt}</p>}
          <Markdown source={p.body} className="mt-2" />
          {p.tags.length > 0 && (
            <ul aria-label="برچسب‌ها" className="mt-10 flex flex-wrap gap-2 border-t border-line pt-6">
              {p.tags.map((t) => (
                <li key={t} className="rounded-pill bg-surface px-3 py-1 text-xs font-semibold text-ink-2">
                  #{t}
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </article>
  );
}
