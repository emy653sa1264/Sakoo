import type { ClubStatus } from '@seko/shared';
import { useQueries, useQuery } from '@tanstack/react-query';
import { ChevronLeft, ChevronRight, Clapperboard, Clock3 } from 'lucide-react';
import { Link, useSearchParams } from 'react-router';
import { EmptyState } from '@/components/common/EmptyState';
import { StatusBadge } from '@/components/common/StatusBadge';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { ADMIN_PAGE_SIZE, clubKeys, fetchAdminMemberships } from '@/features/clubs/api';
import { dayMonth } from '@/features/clubs/steps';
import { faInt, faNum, faRelative } from '@/lib/format';
import { cn } from '@/lib/utils';
import { Initials } from '../components/RegistrationQueue';
import { ClubsAdminTabs } from './ClubsAdminTabs';

export const QUEUE_TABS: { status: ClubStatus; label: string }[] = [
  { status: 'under_review', label: 'در صف داوری' },
  { status: 'approved', label: 'آمادهٔ صدور گواهی' },
  { status: 'correction_required', label: 'منتظر اصلاح' },
  { status: 'certificate_issued', label: 'گواهی صادرشده' },
  { status: 'rejected', label: 'ردشده' },
];

/** `/admin/clubs` — professional-club video review queue (oldest first, as the API sorts it). */
export default function ClubReviewQueuePage() {
  const [params, setParams] = useSearchParams();
  const status = (QUEUE_TABS.find((t) => t.status === params.get('status'))?.status ?? 'under_review') as ClubStatus;
  const page = Math.max(1, Number(params.get('page')) || 1);

  const counts = useQueries({
    queries: QUEUE_TABS.map((t) => ({
      queryKey: [...clubKeys.admin, 'count', t.status],
      queryFn: () => fetchAdminMemberships(t.status, 1, 1),
      select: (r: { total: number }) => r.total,
    })),
  });
  const list = useQuery({
    queryKey: clubKeys.adminList(status, page),
    queryFn: () => fetchAdminMemberships(status, page),
    placeholderData: (p) => p,
  });
  const pages = Math.max(1, Math.ceil((list.data?.total ?? 0) / ADMIN_PAGE_SIZE));
  const go = (s: ClubStatus, p = 1) => setParams(s === 'under_review' && p === 1 ? {} : { status: s, ...(p > 1 ? { page: String(p) } : {}) });
  const now = new Date();

  return (
    <div className="space-y-5 lg:space-y-6">
      <header>
        <h1 className="text-[26px] leading-tight font-extrabold text-ink sm:text-h1">داوری ویدیوی کلوب‌ها</h1>
        <p className="mt-1 text-sm text-ink-2">زاویه، پایداری و اجرای بدون کمک را بسنجید؛ قدیمی‌ترین ارسال اول است.</p>
      </header>
      <ClubsAdminTabs />

      <section className="rounded-card border border-line/70 bg-white shadow-card">
        <div role="tablist" aria-label="وضعیت عضویت" className="flex gap-1 overflow-x-auto border-b border-line px-3 sm:px-5">
          {QUEUE_TABS.map((t, i) => {
            const active = t.status === status;
            const n = counts[i]?.data;
            return (
              <button
                key={t.status}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => go(t.status)}
                className={cn(
                  'relative flex h-14 shrink-0 items-center gap-2 px-3 text-sm font-bold whitespace-nowrap',
                  active ? 'text-ink after:absolute after:inset-x-2 after:bottom-0 after:h-0.5 after:rounded-pill after:bg-primary' : 'text-ink-2 hover:text-ink',
                )}
              >
                {`${t.label} `}
                {n !== undefined && (
                  <span className={cn('rounded-pill px-2 py-0.5 text-[12px]', active ? 'bg-primary text-white' : 'bg-surface text-ink-2')}>{faInt(n)}</span>
                )}
              </button>
            );
          })}
        </div>

        {list.isLoading ? (
          <div className="space-y-3 p-5">
            {[0, 1, 2].map((i) => (
              <Skeleton key={i} className="h-16 rounded-card" />
            ))}
          </div>
        ) : list.error ? (
          <p role="alert" className="p-5 text-sm text-danger">
            {list.error.message}
          </p>
        ) : !list.data?.items.length ? (
          <EmptyState className="m-5" icon={Clapperboard} title="موردی در این فهرست نیست" />
        ) : (
          <ul className="divide-y divide-line">
            {list.data.items.map((m) => {
              const overdue = m.status === 'under_review' && m.reviewDueAt && new Date(m.reviewDueAt) < now;
              const sent = m.video?.submittedAt ?? m.updatedAt;
              return (
                <li key={m.id}>
                  <Link
                    to={`/admin/clubs/${m.id}`}
                    className="flex flex-wrap items-center gap-3 px-4 py-4 hover:bg-surface focus-visible:bg-primary-50 focus-visible:outline-none sm:px-5"
                  >
                    <Initials id={m.id} name={m.holderName} />
                    <span className="min-w-[140px] flex-1">
                      <span className="block font-bold text-ink">{m.holderName}</span>
                      <span className="mt-0.5 block text-[13px] text-ink-2">{`${m.clubTitle} · ${m.disciplineName}`}</span>
                    </span>
                    <span className="text-[13px] text-ink-2">
                      {`ارسال ${faRelative(sent, now)}`}
                      {m.submissionCount > 1 && ` · بار ${faNum(m.submissionCount)}`}
                    </span>
                    {m.status === 'under_review' && m.reviewDueAt && (
                      <span className={cn('inline-flex items-center gap-1 text-[13px] font-semibold', overdue ? 'text-danger' : 'text-warning')}>
                        <Clock3 className="size-3.5" aria-hidden="true" />
                        {overdue ? 'مهلت گذشته' : `مهلت ${dayMonth(m.reviewDueAt)}`}
                      </span>
                    )}
                    <StatusBadge status={m.status} />
                  </Link>
                </li>
              );
            })}
          </ul>
        )}

        {pages > 1 && (
          <div className="flex items-center justify-between gap-3 border-t border-line px-5 py-3 text-sm text-ink-2">
            <span>{`صفحهٔ ${faNum(page)} از ${faNum(pages)}`}</span>
            <div className="flex gap-2">
              <Button variant="outline" size="icon-sm" aria-label="صفحهٔ قبل" disabled={page <= 1} onClick={() => go(status, page - 1)}>
                <ChevronRight aria-hidden="true" />
              </Button>
              <Button variant="outline" size="icon-sm" aria-label="صفحهٔ بعد" disabled={page >= pages} onClick={() => go(status, page + 1)}>
                <ChevronLeft aria-hidden="true" />
              </Button>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
