import { STAGES_PER_BADGE, type LeagueDto } from '@seko/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, Lock, Medal } from 'lucide-react';
import { toast } from 'sonner';
import { EmptyState } from '@/components/common/EmptyState';
import { Button } from '@/components/ui/button';
import { LoadError, Loading, Panel } from '@/features/coach/ui';
import { fetchLeagues, joinLeague, leagueKeys } from '@/features/leagues/api';
import { ProgressLine } from '@/features/onboarding/GettingStarted';
import { faDate, faNum } from '@/lib/format';
import { cn } from '@/lib/utils';

function Stages({ league }: { league: LeagueDto }) {
  return (
    <ol className="grid gap-2 sm:grid-cols-2">
      {league.stages.map((s, i) => {
        const p = league.me?.progress[i];
        return (
          <li key={i} className={cn('rounded-control border p-3', p?.done ? 'border-success/40 bg-success-50' : p && !p.locked ? 'border-primary bg-primary-50' : 'border-line')}>
            <div className="flex items-center gap-2">
              <span className={cn('grid size-6 shrink-0 place-items-center rounded-full text-[12px] font-bold', p?.done ? 'bg-success text-white' : 'border border-line bg-white text-ink-2')}>
                {p?.done ? <Check className="size-3.5" aria-label="کامل شد" /> : p?.locked ? <Lock className="size-3" aria-label="قفل" /> : faNum(i + 1)}
              </span>
              <span className="text-sm font-bold text-ink">{s.title}</span>
            </div>
            <ul className="mt-2 space-y-1 text-[13px] text-ink-2">
              {s.missions.map((m, j) => (
                <li key={j}>
                  {m.title}
                  {m.kind === 'coach' ? ' · تأیید مربی' : ` · ${faNum(p?.missions[j]?.have ?? 0)} از ${faNum(m.target)}`}
                  {p?.missions[j]?.done && ' ✓'}
                </li>
              ))}
            </ul>
          </li>
        );
      })}
    </ol>
  );
}

export default function LeaguesPage() {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: leagueKeys.mine, queryFn: fetchLeagues });
  const join = useMutation({ mutationFn: joinLeague, onSuccess: () => qc.invalidateQueries({ queryKey: leagueKeys.mine }), onError: (e) => toast.error((e as Error).message) });
  if (q.isLoading) return <Loading />;
  if (!q.data) return <LoadError error={q.error} />;
  return (
    <div className="space-y-4">
      <h1 className="text-[26px] font-extrabold text-ink">لیگ‌ها</h1>
      {!q.data.items.length && <EmptyState className="bg-white" icon={Medal} title="فعلاً لیگی برگزار نمی‌شود" />}
      {q.data.items.map((l) => (
        <Panel key={l.id} title={l.title} subtitle={`تا ${faDate(l.endsAt)} · ${faNum(l.players)} شرکت‌کننده${l.ended ? ' · پایان یافت' : ''}`}>
          {l.me ? (
            <div className="mb-4 space-y-2">
              <ProgressLine done={l.me.stagesDone} total={l.stages.length} label="مرحله‌ها" />
              <p className="text-sm font-bold text-ink">
                {faNum(l.me.points)} امتیاز · رتبهٔ {faNum(l.me.rank)} · {faNum(Math.floor(l.me.stagesDone / STAGES_PER_BADGE))} نشان لیگ
              </p>
            </div>
          ) : (
            !l.ended && l.active && <Button className="mb-4" disabled={join.isPending} onClick={() => join.mutate(l.id)}>پیوستن به لیگ</Button>
          )}
          <Stages league={l} />
          {!!l.ranking.length && (
            <>
              <h3 className="mt-5 mb-2 text-sm font-extrabold text-ink">رده‌بندی</h3>
              <ol className="divide-y divide-line text-sm">
                {l.ranking.map((r, i) => (
                  <li key={i} className={cn('flex justify-between gap-3 py-2', r.me && 'font-bold text-primary')}>
                    <span>{faNum(i + 1)}. {r.name}{r.me && ' (شما)'}</span>
                    <span>{faNum(r.points)}</span>
                  </li>
                ))}
              </ol>
            </>
          )}
        </Panel>
      ))}
    </div>
  );
}
