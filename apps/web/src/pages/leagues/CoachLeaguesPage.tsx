import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Medal } from 'lucide-react';
import { toast } from 'sonner';
import { EmptyState } from '@/components/common/EmptyState';
import { Button } from '@/components/ui/button';
import { LoadError, Loading, Panel } from '@/features/coach/ui';
import { approveMission, fetchPendingMissions, leagueKeys } from '@/features/leagues/api';
import { faNum } from '@/lib/format';

export default function CoachLeaguesPage() {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: leagueKeys.pending, queryFn: fetchPendingMissions });
  const approve = useMutation({ mutationFn: approveMission, onSuccess: () => qc.invalidateQueries({ queryKey: leagueKeys.pending }), onError: (e) => toast.error((e as Error).message) });
  if (q.isLoading) return <Loading />;
  if (!q.data) return <LoadError error={q.error} />;
  return (
    <div className="space-y-4">
      <h1 className="text-[26px] font-extrabold text-ink">مأموریت‌های لیگ</h1>
      {!q.data.items.length ? (
        <EmptyState className="bg-white" icon={Medal} title="مأموریتی در انتظار تأیید نیست" />
      ) : (
        <Panel title="در انتظار تأیید شما">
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
      )}
    </div>
  );
}
