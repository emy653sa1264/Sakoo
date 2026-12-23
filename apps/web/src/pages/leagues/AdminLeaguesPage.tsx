import { LeagueInput, LeagueMissionKindLabels, LeagueMissionKinds, defaultLeagueStages, type LeagueMission, type LeagueStage } from '@seko/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Panel } from '@/features/coach/ui';
import { createLeague, fetchAdminLeagues, leagueKeys, setLeagueActive } from '@/features/leagues/api';
import { faDate, faMoney, faNum, parseFaNumber } from '@/lib/format';

const blank: LeagueMission = { kind: 'coach', title: '', target: 1 };

export default function AdminLeaguesPage() {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: leagueKeys.admin, queryFn: fetchAdminLeagues });
  const [title, setTitle] = useState('');
  const [days, setDays] = useState('30');
  const [fee, setFee] = useState('0');
  const [stages, setStages] = useState<LeagueStage[]>(defaultLeagueStages);
  const onError = (e: unknown) => toast.error((e as Error).message);
  const refresh = () => qc.invalidateQueries({ queryKey: leagueKeys.admin });
  const create = useMutation({ mutationFn: createLeague, onSuccess: () => { toast.success('لیگ ساخته شد.'); setTitle(''); return refresh(); }, onError });
  const toggle = useMutation({ mutationFn: (v: { id: string; active: boolean }) => setLeagueActive(v.id, v.active), onSuccess: refresh, onError });
  const setStage = (i: number, s: LeagueStage) => setStages((all) => all.map((x, k) => (k === i ? s : x)));
  const setMission = (i: number, j: number, p: Partial<LeagueMission>) => setStage(i, { ...stages[i]!, missions: stages[i]!.missions.map((m, k) => (k === j ? { ...m, ...p } : m)) });
  const submit = (e: FormEvent) => {
    e.preventDefault();
    const parsed = LeagueInput.safeParse({ title, days: parseFaNumber(days), fee: fee.trim() ? parseFaNumber(fee) : 0, stages });
    if (parsed.success) create.mutate(parsed.data);
    else toast.error(parsed.error.issues[0]?.message ?? 'ورودی نامعتبر است.');
  };
  return (
    <div className="space-y-4">
      <h1 className="text-[26px] font-extrabold text-ink">لیگ‌ها</h1>
      <Panel title="لیگ‌های ساخته‌شده">
        {!q.data?.items.length ? (
          <p className="text-sm text-ink-2">هنوز لیگی نیست.</p>
        ) : (
          <ul className="divide-y divide-line">
            {q.data.items.map((l) => (
              <li key={l.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                <div>
                  <p className="text-sm font-bold text-ink">{l.title}</p>
                  <p className="text-[13px] text-ink-2">تا {faDate(l.endsAt)} · {faNum(l.stages.length)} مرحله · {faNum(l.players)} شرکت‌کننده · {l.fee ? faMoney(l.fee) : 'رایگان'}</p>
                </div>
                <Button variant="outline" disabled={toggle.isPending} onClick={() => toggle.mutate({ id: l.id, active: !l.active })}>{l.active ? 'توقف' : 'فعال‌سازی'}</Button>
              </li>
            ))}
          </ul>
        )}
      </Panel>
      <Panel title="لیگ جدید" subtitle="از امروز شروع می‌شود. تعداد هر مأموریت خودکار به مرحله‌های قبل اضافه می‌شود.">
        <form onSubmit={submit} noValidate className="space-y-3">
          <div className="grid gap-3 sm:grid-cols-[1fr_10rem_12rem]">
            <Input aria-label="عنوان لیگ" placeholder="عنوان لیگ" value={title} onChange={(e) => setTitle(e.target.value)} />
            <Input aria-label="مدت (روز)" inputMode="numeric" value={days} onChange={(e) => setDays(e.target.value)} />
            <Input aria-label="هزینهٔ ورود (تومان، ۰ = رایگان)" placeholder="هزینهٔ ورود (تومان)" inputMode="numeric" value={fee} onChange={(e) => setFee(e.target.value)} />
          </div>
          {stages.map((s, i) => (
            <details key={i} className="rounded-control border border-line p-3">
              <summary className="cursor-pointer text-sm font-bold text-ink">{faNum(i + 1)}. {s.title} · {s.missions.map((m) => m.title).join('، ')}</summary>
              <div className="mt-3 space-y-2">
                <Input aria-label={`عنوان مرحلهٔ ${faNum(i + 1)}`} value={s.title} onChange={(e) => setStage(i, { ...s, title: e.target.value })} />
                {s.missions.map((m, j) => (
                  <div key={j} className="grid gap-2 sm:grid-cols-[14rem_1fr_6rem_auto]">
                    <select aria-label="نوع مأموریت" className="h-12 rounded-control border border-line bg-white px-3 text-sm" value={m.kind} onChange={(e) => setMission(i, j, { kind: e.target.value as LeagueMission['kind'] })}>
                      {LeagueMissionKinds.map((k) => <option key={k} value={k}>{LeagueMissionKindLabels[k]}</option>)}
                    </select>
                    <Input aria-label="عنوان مأموریت" value={m.title} onChange={(e) => setMission(i, j, { title: e.target.value })} />
                    <Input aria-label="تعداد" inputMode="numeric" value={String(m.target)} onChange={(e) => setMission(i, j, { target: parseFaNumber(e.target.value) || 1 })} />
                    <Button type="button" variant="outline" disabled={s.missions.length === 1} onClick={() => setStage(i, { ...s, missions: s.missions.filter((_, k) => k !== j) })}>حذف</Button>
                  </div>
                ))}
                {s.missions.length < 3 && <Button type="button" variant="outline" onClick={() => setStage(i, { ...s, missions: [...s.missions, blank] })}>افزودن مأموریت</Button>}
              </div>
            </details>
          ))}
          <Button type="submit" disabled={create.isPending}>ساخت لیگ</Button>
        </form>
      </Panel>
    </div>
  );
}
