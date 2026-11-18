import { useQuery } from '@tanstack/react-query';
import { Gavel } from 'lucide-react';
import { EmptyState } from '@/components/common/EmptyState';
import { Skeleton } from '@/components/ui/skeleton';
import { compKeys, fetchRefereeing } from '@/features/competitions/api';
import { cn } from '@/lib/utils';
import { MatchEditor } from './manage/ManageDetailPage';
import { MatchBox, WRAP } from './parts';

/** /competitions/refereeing — playable matches of the competitions I referee (enter result, confirm). */
export default function RefereePage() {
  const list = useQuery({ queryKey: [...compKeys.all, 'refereeing'], queryFn: fetchRefereeing });
  return (
    <div className={cn(WRAP, 'max-w-3xl py-8 sm:py-10')}>
      <h1 className="text-[26px] font-extrabold text-ink">داوری من</h1>
      {list.isLoading ? <Skeleton className="mt-4 h-40 rounded-card" /> : !list.data?.length ? (
        <EmptyState className="mt-4 bg-white" icon={Gavel} title="مسابقهٔ قابل داوری ندارید" description="وقتی برگزارکننده شما را به‌عنوان داور تعیین کند و مسابقه شروع شود، مسابقه‌ها اینجا نمایش داده می‌شود." />
      ) : (
        <ul className="mt-4 grid gap-3 sm:grid-cols-2">
          {list.data.map((m) => (
            <li key={m.id}>
              <p className="mb-1 text-[13px] font-bold text-ink-2">{m.competitionTitle} · {m.categoryLabel}</p>
              <MatchBox m={m} action={<MatchEditor m={m} competitionId={m.competitionId} started finished={false} />} />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
