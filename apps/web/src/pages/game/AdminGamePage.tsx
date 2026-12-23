import { GameActivityKinds, GameActivityLabels, GameLabels, GameMetricLabels, GameMetrics, GameMissionInput, GamePeriodLabels, GamePeriods, GamePointsPatch, Games, type GamePoints } from '@seko/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ListChecks, Star, Users } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { toast } from 'sonner';
import { StatCard } from '@/components/common/StatCard';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { saveSettings } from '@/features/admin/platform-api';
import { LoadError, Loading, Panel } from '@/features/coach/ui';
import { createMission, fetchAdminGame, gameKeys, setMissionActive } from '@/features/game/api';
import { faNum, parseFaNumber } from '@/lib/format';

const select = 'mt-1.5 h-12 w-full rounded-control border border-line bg-white px-3 text-sm font-normal text-ink';
const onError = (e: unknown) => toast.error((e as Error).message);

function PointsForm({ points }: { points: GamePoints }) {
  const qc = useQueryClient();
  const [v, setV] = useState(() => Object.fromEntries(GameActivityKinds.map((k) => [k, faNum(points[k])])) as Record<string, string>);
  const save = useMutation({
    mutationFn: (gamePoints: Partial<GamePoints>) => saveSettings({ gamePoints: gamePoints as GamePoints }),
    onSuccess: () => { toast.success('امتیازها ذخیره شد. از فعالیت بعدی اثر دارد.'); return qc.invalidateQueries({ queryKey: gameKeys.admin }); },
    onError,
  });
  const submit = (e: FormEvent) => {
    e.preventDefault();
    const parsed = GamePointsPatch.safeParse(Object.fromEntries(GameActivityKinds.map((k) => [k, v[k]!.trim() ? parseFaNumber(v[k]!) : NaN])));
    if (parsed.success) save.mutate(parsed.data);
    else toast.error('هر امتیاز باید عددی صحیح بین ۰ تا ۱۰۰۰ باشد.');
  };
  return (
    <form onSubmit={submit} noValidate className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
      {GameActivityKinds.map((k) => (
        <label key={k} className="block text-sm font-bold text-ink">
          {GameActivityLabels[k]}
          <Input className="mt-1.5" inputMode="numeric" value={v[k]} onChange={(e) => setV({ ...v, [k]: e.target.value })} />
        </label>
      ))}
      <Button type="submit" className="self-end" disabled={save.isPending}>ذخیرهٔ امتیازها</Button>
    </form>
  );
}

const empty = { title: '', game: 'walk', metric: 'steps', target: '', period: 'week', points: '', sponsorName: '', sponsorUrl: '' };

function MissionForm() {
  const qc = useQueryClient();
  const [f, setF] = useState(empty);
  const create = useMutation({ mutationFn: createMission, onSuccess: (d) => { toast.success('مأموریت ساخته شد.'); setF(empty); qc.setQueryData(gameKeys.admin, d); }, onError });
  const submit = (e: FormEvent) => {
    e.preventDefault();
    const parsed = GameMissionInput.safeParse({ ...f, target: parseFaNumber(f.target), points: parseFaNumber(f.points) });
    if (parsed.success) create.mutate(parsed.data);
    else toast.error(parsed.error.issues[0]?.message ?? 'ورودی نامعتبر است.');
  };
  const text = (k: keyof typeof empty, label: string, props: object = {}) => (
    <label className="block text-sm font-bold text-ink">{label}<Input className="mt-1.5" value={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.value })} {...props} /></label>
  );
  const pick = (k: 'game' | 'metric' | 'period', label: string, options: readonly string[], labels: Record<string, string>) => (
    <label className="block text-sm font-bold text-ink">
      {label}
      <select className={select} value={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.value })}>{options.map((o) => <option key={o} value={o}>{labels[o]}</option>)}</select>
    </label>
  );
  return (
    <form onSubmit={submit} noValidate className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
      {text('title', 'عنوان مأموریت')}
      {pick('game', 'بازی', Games, GameLabels)}
      {pick('metric', 'چه چیزی شمرده شود', GameMetrics, GameMetricLabels)}
      {text('target', 'هدف', { inputMode: 'numeric' })}
      {pick('period', 'دوره', GamePeriods, GamePeriodLabels)}
      {text('points', 'امتیاز', { inputMode: 'numeric' })}
      {text('sponsorName', 'نام حامی (اختیاری)')}
      {text('sponsorUrl', 'لینک حامی (اختیاری)', { dir: 'ltr', placeholder: 'https://' })}
      <Button type="submit" className="self-end" disabled={create.isPending}>ساخت مأموریت</Button>
    </form>
  );
}

/** Admin: the rules of the gamification engine. Everything else runs by itself. */
export default function AdminGamePage() {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: gameKeys.admin, queryFn: fetchAdminGame });
  const toggle = useMutation({ mutationFn: (v: { id: string; active: boolean }) => setMissionActive(v.id, v.active), onSuccess: (d) => qc.setQueryData(gameKeys.admin, d), onError });
  if (q.isLoading) return <Loading />;
  const d = q.data;
  if (!d) return <LoadError error={q.error} />;
  return (
    <div className="space-y-5">
      <h1 className="text-[26px] font-extrabold text-ink">بازی و امتیاز</h1>
      <div className="grid gap-3 sm:grid-cols-3">
        <StatCard icon={Users} label="بازیکنان" value={d.stats.players} />
        <StatCard icon={Star} label="کل امتیاز داده‌شده" value={d.stats.points} tone="saffron" />
        <StatCard icon={ListChecks} label="مأموریت‌های انجام‌شده" value={d.stats.missionsDone} tone="success" />
      </div>
      <Panel title="امتیاز هر فعالیت"><PointsForm points={d.points} /></Panel>
      <Panel title="مأموریت جدید" subtitle="نام حامی کنار مأموریت نمایش داده می‌شود (جای درآمد اسپانسری)."><MissionForm /></Panel>
      <Panel title="مأموریت‌ها">
        <ul className="divide-y divide-line">
          {d.missions.map((m) => (
            <li key={m.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
              <div className={m.active ? '' : 'opacity-60'}>
                <p className="text-sm font-bold text-ink">{m.title}{m.sponsorName && ` · حامی: ${m.sponsorName}`}</p>
                <p className="text-[13px] text-ink-2">{GameLabels[m.game]} · {GamePeriodLabels[m.period]} · هدف {faNum(m.target.toLocaleString('en-US'))} {GameMetricLabels[m.metric]} · {faNum(m.points)} امتیاز · {faNum(m.completions)} بار انجام شده</p>
              </div>
              <Button variant="outline" disabled={toggle.isPending} aria-label={`${m.active ? 'توقف' : 'فعال‌سازی'} ${m.title}`} onClick={() => toggle.mutate({ id: m.id, active: !m.active })}>{m.active ? 'توقف' : 'فعال‌سازی'}</Button>
            </li>
          ))}
        </ul>
      </Panel>
    </div>
  );
}
