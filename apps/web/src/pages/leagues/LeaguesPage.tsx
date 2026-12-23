import { STAGES_PER_BADGE, type LeagueDto } from '@seko/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, Lock, Medal } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router';
import { toast } from 'sonner';
import { EmptyState } from '@/components/common/EmptyState';
import { Button } from '@/components/ui/button';
import { LoadError, Loading, Panel } from '@/features/coach/ui';
import { fetchLeagues, joinLeague, leagueKeys } from '@/features/leagues/api';
import { ProgressLine } from '@/features/onboarding/GettingStarted';
import { faDate, faMoney, faNum } from '@/lib/format';
import { cn } from '@/lib/utils';

/** Where a student goes to do an automatically counted mission. */
const ACTION = { attendance: ['/student/classes', 'کلاس‌های من'], checkin: ['/challenges', 'ثبت تمرین'], lesson: ['/courses', 'دوره‌ها'] } as const;

/** One stage in full (the current one unless another is picked) above the whole path. */
function Stages({ league }: { league: LeagueDto }) {
  const progress = league.me?.progress;
  const open = progress?.findIndex((p) => !p.done) ?? 0;
  const current = open < 0 ? league.stages.length - 1 : open;
  const [picked, setPicked] = useState<number>();
  const i = picked ?? current;
  const stage = league.stages[i]!;
  const p = progress?.[i];
  const live = !!league.me && !league.ended && league.active;
  return (
    <div className="space-y-4">
      <section aria-label="مرحلهٔ انتخاب‌شده" className="rounded-card border border-primary bg-primary-50 p-4">
        <p className="text-[13px] text-ink-2">{p?.done ? 'کامل شده' : p?.locked ? 'هنوز قفل است' : i === current && league.me ? 'الان این مرحله' : 'پیش‌نمایش'}</p>
        <h3 className="text-[18px] font-extrabold text-ink">{stage.title}</h3>
        <ul className="mt-3 space-y-2">
          {stage.missions.map((m, j) => {
            const done = p?.missions[j]?.done;
            const action = m.kind !== 'coach' && m.kind !== 'parent' && live && !done && !p?.locked ? ACTION[m.kind] : undefined;
            return (
              <li key={j} className="flex items-center justify-between gap-3 rounded-control bg-white p-3">
                <div>
                  <p className="text-sm font-bold text-ink">{m.title}</p>
                  <p className="text-[13px] text-ink-2">{done ? 'انجام شد ✓' : m.kind === 'coach' ? 'مربی شما تأیید می‌کند' : m.kind === 'parent' ? 'والدین شما تأیید می‌کنند (اگر وصل نیستند، مربی)' : `${faNum(p?.missions[j]?.have ?? 0)} از ${faNum(m.target)}`}</p>
                </div>
                {action && (
                  <Button asChild size="sm"><Link to={action[0]}>{action[1]}</Link></Button>
                )}
              </li>
            );
          })}
        </ul>
      </section>
      <ol aria-label="مسیر مرحله‌ها" className="flex flex-wrap gap-2">
        {league.stages.map((s, n) => {
          const q = progress?.[n];
          return (
            <li key={n}>
              <button
                type="button"
                aria-label={`${s.title}${q?.done ? '، کامل شد' : q?.locked ? '، قفل' : ''}`}
                aria-pressed={n === i}
                onClick={() => setPicked(n)}
                className={cn('grid size-10 place-items-center rounded-full border text-[13px] font-bold', q?.done ? 'border-success bg-success text-white' : n === current ? 'border-primary bg-primary text-white' : 'border-line bg-white text-ink-2', n === i && 'ring-2 ring-primary ring-offset-2')}
              >
                {q?.done ? <Check className="size-4" aria-hidden="true" /> : q?.locked ? <Lock className="size-3.5" aria-hidden="true" /> : faNum(n + 1)}
              </button>
            </li>
          );
        })}
      </ol>
    </div>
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
            !l.ended && l.active && <Button className="mb-4" disabled={join.isPending} onClick={() => join.mutate(l.id)}>{l.fee ? `پرداخت ${faMoney(l.fee)} از کیف پول و پیوستن` : 'پیوستن رایگان به لیگ'}</Button>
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
