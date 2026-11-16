import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, Trash2 } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { Link, useParams } from 'react-router';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { assignProgram, coachKeys, fetchClasses, fetchProgram, updateProgram, type ProgramDetail, type ProgramItem } from '@/features/coach/api';
import { LoadError, Loading, PageHeader, Panel } from '@/features/coach/ui';
import { faDate, faInt, faNum, parseFaNumber } from '@/lib/format';
import { cn } from '@/lib/utils';

const strip = ({ week, title, detail, durationMin }: ProgramItem) => ({
  week,
  title,
  ...(detail ? { detail } : {}),
  ...(durationMin ? { durationMin } : {}),
});

function AssignPanel({ p }: { p: ProgramDetail }) {
  const qc = useQueryClient();
  const classes = useQuery({ queryKey: coachKeys.classes(), queryFn: () => fetchClasses() });
  const [picked, setPicked] = useState<string[]>([]);
  const assign = useMutation({
    mutationFn: () => assignProgram(p.id, { classIds: picked }),
    onSuccess: (updated) => {
      qc.setQueryData(coachKeys.program(p.id), updated);
      qc.invalidateQueries({ queryKey: coachKeys.all });
      toast.success('برنامه به کلاس اختصاص یافت؛ هنرجویان مطلع شدند');
      setPicked([]);
    },
    onError: (e: Error) => toast.error(e.message),
  });
  return (
    <Panel id="assign-title" title="اختصاص به کلاس" subtitle="هر کلاس در هر زمان یک برنامه دارد؛ برنامهٔ قبلی کلاس جایگزین می‌شود.">
      {classes.isLoading ? (
        <Loading className="min-h-24" />
      ) : !classes.data?.length ? (
        <p className="text-sm text-ink-2">
          کلاسی ندارید.{' '}
          <Link to="/coach/classes/new" className="font-bold text-primary">
            ساخت کلاس
          </Link>
        </p>
      ) : (
        <>
          <ul className="divide-y divide-line">
            {classes.data.map((c) => {
              const assigned = p.classIds.includes(c.id);
              const checked = assigned || picked.includes(c.id);
              return (
                <li key={c.id}>
                  <label className={cn('flex items-center gap-3 py-2.5', assigned ? 'cursor-default' : 'cursor-pointer')}>
                    <input
                      type="checkbox"
                      className="size-5 accent-primary"
                      checked={checked}
                      disabled={assigned}
                      onChange={() => setPicked((x) => (x.includes(c.id) ? x.filter((y) => y !== c.id) : [...x, c.id]))}
                    />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-bold text-ink">{c.title}</span>
                      <span className="block text-caption font-normal text-ink-2">
                        {faInt(c.studentCount)} هنرجو{assigned ? ' · این برنامه' : c.programId ? ' · برنامهٔ دیگری دارد' : ''}
                      </span>
                    </span>
                  </label>
                </li>
              );
            })}
          </ul>
          <Button className="mt-3 w-full sm:w-auto" disabled={!picked.length || assign.isPending} onClick={() => assign.mutate()}>
            اختصاص برنامه
          </Button>
        </>
      )}
    </Panel>
  );
}

/** Program detail («اجرای برنامهٔ جلسه», board 05): week-by-week exercises, editing and class assignment. */
export default function ProgramDetailPage() {
  const { id = '' } = useParams();
  const qc = useQueryClient();
  const q = useQuery({ queryKey: coachKeys.program(id), queryFn: () => fetchProgram(id) });
  const [week, setWeek] = useState<number | null>(null);
  const [title, setTitle] = useState('');
  const [minutes, setMinutes] = useState('');

  const patch = useMutation({
    mutationFn: (items: ReturnType<typeof strip>[]) => updateProgram(id, { items }),
    onSuccess: (p) => {
      qc.setQueryData(coachKeys.program(id), p);
      qc.invalidateQueries({ queryKey: coachKeys.programs() });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  if (q.isLoading) return <Loading />;
  if (q.isError || !q.data) return <LoadError error={q.error} />;
  const p = q.data;
  const w = week ?? p.currentWeek;
  const items = p.items.filter((i) => i.week === w);
  const pct = Math.round((p.currentWeek / p.weeks) * 100);
  const totalMin = items.reduce((s, i) => s + (i.durationMin ?? 0), 0);

  const add = (e: FormEvent) => {
    e.preventDefault();
    const t = title.trim();
    if (t.length < 2) return;
    const m = parseFaNumber(minutes);
    patch.mutate([...p.items.map(strip), { week: w, title: t, ...(m > 0 ? { durationMin: Math.min(240, Math.round(m)) } : {}) }], {
      onSuccess: () => {
        setTitle('');
        setMinutes('');
      },
    });
  };

  return (
    <div>
      <PageHeader
        title={p.title}
        subtitle={[p.disciplineName, p.level].filter(Boolean).join(' · ')}
        back={{ to: '/coach/programs', label: 'بازگشت به برنامه‌ها' }}
      />
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)] lg:gap-5">
        <div className="space-y-4">
          <div className="rounded-card border border-line/70 bg-white p-5">
            <div className="flex items-center justify-between gap-3">
              <div>
                <p className="text-caption font-normal text-ink-2">{`هفتهٔ ${faInt(p.currentWeek)} از ${faInt(p.weeks)}`}</p>
                <p className="mt-0.5 text-[17px] font-extrabold text-ink">{p.description ?? `${faInt(p.sessionsPerWeek)} جلسه در هفته`}</p>
              </div>
              <span className="text-caption font-normal text-ink-2">{faInt(pct)}٪ دوره</span>
            </div>
            <span className="mt-3 block h-2 overflow-hidden rounded-pill bg-surface" aria-hidden="true">
              <span className="block h-full rounded-pill bg-primary" style={{ width: `${pct}%` }} />
            </span>
            <p className="mt-2 text-caption font-normal text-ink-2">شروع {faDate(`${p.startsOn}T12:00:00+03:30`)}</p>
          </div>

          <div role="group" aria-label="انتخاب هفته" className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1">
            {Array.from({ length: p.weeks }, (_, i) => i + 1).map((n) => (
              <button
                key={n}
                type="button"
                aria-pressed={w === n}
                ref={week === null && n === p.currentWeek ? (el) => el?.scrollIntoView({ block: 'nearest', inline: 'center' }) : undefined}
                aria-label={`هفتهٔ ${faNum(n)}`}
                onClick={() => setWeek(n)}
                className={cn(
                  'flex h-14 w-12 shrink-0 flex-col items-center justify-center rounded-control border text-[15px] font-extrabold',
                  w === n ? 'border-primary bg-primary text-white' : 'border-line bg-white text-ink',
                )}
              >
                <span className={cn('text-[10px] font-medium', w === n ? 'text-white/75' : 'text-ink-2')}>هفته</span>
                {faNum(n)}
              </button>
            ))}
          </div>

          <Panel title={`تمرین‌های هفتهٔ ${faNum(w)}`} subtitle={totalMin ? `حدود ${faInt(totalMin)} دقیقه` : undefined}>
            {items.length === 0 ? (
              <p className="mb-3 rounded-control bg-surface p-4 text-center text-sm text-ink-2">برای این هفته تمرینی ثبت نشده است.</p>
            ) : (
              <ol aria-label={`تمرین‌های هفتهٔ ${faNum(w)}`} className="divide-y divide-line">
                {items.map((it, i) => (
                  <li key={it.id} className="flex items-center gap-3 py-3">
                    <span className="grid size-8 shrink-0 place-items-center rounded-full bg-primary-50 text-[13px] font-bold text-primary">
                      {faNum(i + 1)}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-[15px] font-bold text-ink">{it.title}</span>
                      {(it.detail || it.durationMin) && (
                        <span className="block text-caption font-normal text-ink-2">
                          {[it.detail, it.durationMin ? `${faInt(it.durationMin)} دقیقه` : null].filter(Boolean).join(' · ')}
                        </span>
                      )}
                    </span>
                    <Button
                      size="icon-sm"
                      variant="ghost"
                      aria-label={`حذف ${it.title}`}
                      disabled={patch.isPending}
                      onClick={() => patch.mutate(p.items.filter((x) => x.id !== it.id).map(strip))}
                    >
                      <Trash2 aria-hidden="true" />
                    </Button>
                  </li>
                ))}
              </ol>
            )}
            <form onSubmit={add} className="mt-3 flex flex-wrap gap-2 border-t border-line pt-3">
              <label htmlFor="new-item" className="sr-only">
                تمرین جدید
              </label>
              <Input id="new-item" className="min-w-0 flex-[3_1_180px]" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="تمرین جدید" maxLength={80} />
              <label htmlFor="new-min" className="sr-only">
                مدت (دقیقه)
              </label>
              <Input id="new-min" className="w-28 flex-[1_1_90px]" inputMode="numeric" value={minutes} onChange={(e) => setMinutes(e.target.value)} placeholder="دقیقه" />
              <Button type="submit" size="lg" variant="outline" disabled={title.trim().length < 2 || patch.isPending}>
                <Plus aria-hidden="true" />
                افزودن تمرین
              </Button>
            </form>
          </Panel>
        </div>
        <div>
          <AssignPanel p={p} />
        </div>
      </div>
    </div>
  );
}
