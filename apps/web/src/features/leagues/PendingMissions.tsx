import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Medal } from 'lucide-react';
import { toast } from 'sonner';
import { EmptyState } from '@/components/common/EmptyState';
import { Button } from '@/components/ui/button';
import { LoadError, Loading, Panel } from '@/features/coach/ui';
import { faNum } from '@/lib/format';
import { approveMission, fetchPendingMissions, leagueKeys } from './api';

/** League missions waiting for this coach or parent to confirm. */
export function PendingMissions({ as, hideEmpty = false }: { as: 'coach' | 'parent'; hideEmpty?: boolean }) {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: leagueKeys.pending(as), queryFn: () => fetchPendingMissions(as) });
  const approve = useMutation({
    mutationFn: (p: Parameters<typeof approveMission>[1]) => approveMission(as, p),
    onSuccess: () => { toast.success('مأموریت تأیید شد.'); return qc.invalidateQueries({ queryKey: leagueKeys.pending(as) }); },
    onError: (e) => toast.error((e as Error).message),
  });
  if (q.isLoading) return hideEmpty ? null : <Loading />;
  if (!q.data) return <LoadError error={q.error} />;
  if (!q.data.items.length) return hideEmpty ? null : <EmptyState className="bg-white" icon={Medal} title="مأموریتی در انتظار تأیید نیست" />;
  return (
    <Panel title="مأموریت‌های لیگ در انتظار تأیید شما">
      <ul className="divide-y divide-line">
        {q.data.items.map((p) => (
          <li key={`${p.entryId}:${p.stage}:${p.mission}`} className="flex flex-wrap items-center justify-between gap-3 py-3">
            <div>
              <p className="text-sm font-bold text-ink">{p.studentName} · {p.missionTitle}</p>
              <p className="text-[13px] text-ink-2">{p.leagueTitle} · مرحلهٔ {faNum(p.stage + 1)}: {p.stageTitle}</p>
            </div>
            <Button disabled={approve.isPending} aria-label={`تأیید ${p.missionTitle} برای ${p.studentName}`} onClick={() => approve.mutate(p)}>تأیید</Button>
          </li>
        ))}
      </ul>
    </Panel>
  );
}
