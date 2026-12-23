import { GameLabels, GameMetricLabels, GamePeriodLabels, GameLogInput, Games, type GameBoardQuery, type GameDto } from '@seko/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, Flame, Star, Trophy } from 'lucide-react';
import { useState, type FormEvent, type ReactNode } from 'react';
import { Link } from 'react-router';
import { toast } from 'sonner';
import { StatCard } from '@/components/common/StatCard';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Progress } from '@/components/ui/progress';
import { Chip, LoadError, Loading, Panel } from '@/features/coach/ui';
import { fetchBoard, fetchGame, gameKeys, logActivity } from '@/features/game/api';
import { ProgressLine } from '@/features/onboarding/GettingStarted';
import { faDate, faNum, parseFaNumber } from '@/lib/format';
import { cn } from '@/lib/utils';

function useLog() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: logActivity,
    onSuccess: (d: GameDto) => {
      const before = qc.getQueryData<GameDto>(gameKeys.me)?.points ?? d.points;
      toast.success(d.points > before ? `ثبت شد؛ ${faNum(d.points - before)} امتیاز گرفتید.` : 'ثبت شد.');
      qc.setQueryData(gameKeys.me, d);
      return qc.invalidateQueries({ queryKey: ['game', 'board'] });
    },
    onError: (e) => toast.error((e as Error).message),
  });
}

function NumberForm({ kind, label, unit, hint }: { kind: 'steps' | 'weight'; label: string; unit: string; hint: string }) {
  const log = useLog();
  const [value, setValue] = useState('');
  const submit = (e: FormEvent) => {
    e.preventDefault();
    const parsed = GameLogInput.safeParse({ kind, value: parseFaNumber(value) });
    if (parsed.success) log.mutate(parsed.data, { onSuccess: () => setValue('') });
    else toast.error(kind === 'steps' ? 'تعداد قدم باید بین ۱ تا ۴۰٬۰۰۰ باشد.' : 'وزن را به کیلوگرم وارد کنید.');
  };
  return (
    <form onSubmit={submit} noValidate>
      <label className="block text-sm font-bold text-ink">
        {label}
        <span className="mt-1.5 flex gap-2">
          <Input inputMode={kind === 'steps' ? 'numeric' : 'decimal'} placeholder={unit} value={value} onChange={(e) => setValue(e.target.value)} />
          <Button type="submit" className="h-12 shrink-0" disabled={log.isPending || !value.trim()} aria-label={`ثبت ${label}`}>ثبت</Button>
        </span>
      </label>
      <p className="mt-1.5 text-caption font-normal text-ink-2">{hint}</p>
    </form>
  );
}

function LogPanel({ d }: { d: GameDto }) {
  const log = useLog();
  const last = d.weights.at(-1);
  return (
    <Panel title="امروز چه کردید؟" subtitle="حضور در کلاس، چالش، درس، نشان و مسابقه خودکار حساب می‌شود.">
      <div className="space-y-5">
        <NumberForm kind="steps" label="پیاده‌روی امروز" unit="تعداد قدم" hint={d.todaySteps ? `ثبت‌شده: ${faNum(d.todaySteps.toLocaleString('en-US'))} قدم؛ عدد جدید جای آن می‌نشیند.` : 'عدد گوشی یا ساعت هوشمند را وارد کنید.'} />
        {d.canLogWeight && (
          <NumberForm kind="weight" label="وزن این هفته" unit="کیلوگرم" hint={last ? `آخرین ثبت: ${faNum(last.value)} کیلوگرم، ${faDate(last.day)}. فقط خودتان می‌بینید.` : 'برای ثبت منظم امتیاز می‌گیرید، نه برای کم‌شدن وزن. فقط خودتان می‌بینید.'} />
        )}
        {d.children.map((c) => (
          <div key={c.id} className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm font-bold text-ink">فعالیت ورزشی با {c.name}</p>
            <Button variant="outline" disabled={c.doneToday || log.isPending} onClick={() => log.mutate({ kind: 'family', childId: c.id })}>{c.doneToday ? 'امروز ثبت شد' : 'انجام دادیم'}</Button>
          </div>
        ))}
      </div>
    </Panel>
  );
}

function Missions({ d }: { d: GameDto }) {
  return (
    <Panel title="مأموریت‌ها" subtitle="با کامل شدن، امتیاز خودکار اضافه می‌شود.">
      <div className="space-y-5">
        {Games.filter((g) => d.missions.some((m) => m.game === g)).map((g) => (
          <section key={g} aria-label={GameLabels[g]}>
            <h3 className="mb-2 text-sm font-extrabold text-ink">{GameLabels[g]}</h3>
            <ul className="space-y-2">
              {d.missions.filter((m) => m.game === g).map((m) => (
                <li key={m.id} className="rounded-control border border-line p-3">
                  <div className="mb-2 flex flex-wrap items-center gap-2">
                    <p className="text-sm font-bold text-ink">{m.title}</p>
                    <span className="text-caption font-normal text-ink-2">{GamePeriodLabels[m.period]}</span>
                    <Chip tone={m.done ? 'success' : 'saffron'} className="ms-auto">{m.done && <Check className="size-3.5" aria-hidden="true" />}{m.done ? 'انجام شد' : `${faNum(m.points)} امتیاز`}</Chip>
                  </div>
                  {!m.done && <ProgressLine done={m.have} total={m.target} label={GameMetricLabels[m.metric]} />}
                  {m.sponsorName && (
                    <p className="mt-2 text-caption font-normal text-ink-2">
                      با حمایت {m.sponsorUrl ? <a href={m.sponsorUrl} target="_blank" rel="noopener noreferrer sponsored" className="text-primary hover:underline">{m.sponsorName}</a> : m.sponsorName}
                    </p>
                  )}
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </Panel>
  );
}

function Pick<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: [T, string][]; onChange: (v: T) => void }) {
  return (
    <div role="group" aria-label={label} className="flex flex-wrap rounded-control bg-surface p-1">
      {options.map(([v, text]) => (
        <button key={v} type="button" aria-pressed={v === value} onClick={() => onChange(v)} className={cn('h-9 flex-1 rounded-control px-3 text-sm font-bold whitespace-nowrap', v === value ? 'bg-white text-ink shadow-card' : 'text-ink-2')}>{text}</button>
      ))}
    </div>
  );
}

function Board() {
  const [q, setQ] = useState<GameBoardQuery>({ scope: 'people', period: 'week' });
  const board = useQuery({ queryKey: gameKeys.board(q), queryFn: () => fetchBoard(q) });
  let body: ReactNode = <Loading className="min-h-32" />;
  if (board.isError) body = <LoadError error={board.error} />;
  else if (board.data && !board.data.rows.length) body = <p className="py-4 text-sm text-ink-2">{q.scope === 'teams' ? 'هنوز تیمی امتیاز ندارد. هر تیم شاگردان یک مربی است (حداقل ۳ نفر).' : 'هنوز کسی امتیاز نگرفته است؛ اولین نفر باشید.'}</p>;
  else if (board.data) {
    body = (
      <>
        <ol className="divide-y divide-line text-sm">
          {board.data.rows.map((r, i) => (
            <li key={i} className={cn('flex justify-between gap-3 py-2.5', r.me ? 'font-bold text-primary' : 'text-ink')}>
              <span>{faNum(i + 1)}. {r.name}{r.me && (q.scope === 'teams' ? ' (تیم شما)' : ' (شما)')}</span>
              <span>{faNum(r.points.toLocaleString('en-US'))}</span>
            </li>
          ))}
        </ol>
        {!!board.data.myRank && board.data.myRank > board.data.rows.length && <p className="border-t border-line pt-2.5 text-sm font-bold text-primary">رتبهٔ شما: {faNum(board.data.myRank)}</p>}
      </>
    );
  }
  return (
    <Panel title="رده‌بندی" subtitle={q.scope === 'teams' ? 'میانگین امتیاز هر عضو' : undefined}>
      <div className="mb-3 grid gap-2">
        <Pick label="نوع رقابت" value={q.scope} options={[['people', 'فردی'], ['teams', 'گروهی']]} onChange={(scope) => setQ({ ...q, scope })} />
        <Pick label="بازه" value={q.period} options={[['week', 'این هفته'], ['all', 'از ابتدا']]} onChange={(period) => setQ({ ...q, period })} />
      </div>
      {body}
    </Panel>
  );
}

/** The gamification page, the same for every member: level, today's log, missions and leaderboards. */
export default function GamePage() {
  const q = useQuery({ queryKey: gameKeys.me, queryFn: fetchGame });
  if (q.isLoading) return <Loading />;
  const d = q.data;
  if (!d) return <LoadError error={q.error} />;
  return (
    <div className="mx-auto max-w-5xl space-y-4 p-4">
      <h1 className="text-[26px] font-extrabold text-ink">بازی و امتیاز</h1>
      <section aria-label="سطح شما" className="rounded-card bg-navy p-5 text-white">
        <p className="text-caption font-normal text-white/70">سطح {faNum(d.level.level)}</p>
        <p className="text-[22px] font-extrabold">{d.level.name}</p>
        <Progress className="mt-3" value={Math.round(((d.points - d.level.from) / (d.level.next - d.level.from)) * 100)} aria-label="پیشرفت تا سطح بعد" />
        <p className="mt-2 text-sm text-white/80">{faNum(d.level.next - d.points)} امتیاز تا سطح {faNum(d.level.level + 1)}</p>
      </section>
      <div className="grid gap-3 sm:grid-cols-3">
        <StatCard icon={Star} label="کل امتیاز" value={d.points} tone="saffron" />
        <StatCard icon={Trophy} label="امتیاز این هفته" value={d.weekPoints} />
        <StatCard icon={Flame} label="روزهای پشت‌سرهم" value={d.streak} unit="روز" tone="success" />
      </div>
      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
        <div className="space-y-4">
          <LogPanel d={d} />
          <Missions d={d} />
        </div>
        <div className="space-y-4">
          <Board />
          <Panel title="راه‌های دیگر امتیاز گرفتن">
            <div className="flex flex-wrap gap-2">
              {([['/challenges', 'چالش‌ها'], ['/courses', 'دوره‌ها'], ['/competitions', 'مسابقات']] as const).map(([to, label]) => <Button key={to} asChild variant="outline"><Link to={to}>{label}</Link></Button>)}
            </div>
          </Panel>
        </div>
      </div>
    </div>
  );
}
