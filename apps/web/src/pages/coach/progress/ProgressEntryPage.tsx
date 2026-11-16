import { normalizePersianText, SKILLS } from '@seko/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Award, Minus, Plus, Search } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { toast } from 'sonner';
import { SkillArc } from '@/components/brand/SkillArc';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { coachKeys, fetchProgress, fetchStudents, recordProgress, type StudentRow } from '@/features/coach/api';
import { LoadError, Loading, PageHeader, PersonAvatar } from '@/features/coach/ui';
import { faDate, faNum, faPercent } from '@/lib/format';
import { cn } from '@/lib/utils';

interface SkillOption {
  key: string;
  name: string;
  previous: number;
  previousAt?: string;
  custom?: boolean;
}

function StudentPicker({ students, onPick }: { students: StudentRow[]; onPick: (id: string) => void }) {
  const [q, setQ] = useState('');
  const needle = normalizePersianText(q);
  const rows = students.filter((s) => !needle || normalizePersianText(s.name).includes(needle));
  return (
    <div>
      <div className="relative mb-3">
        <Search className="pointer-events-none absolute start-3.5 top-1/2 size-[18px] -translate-y-1/2 text-ink-2/70" aria-hidden="true" />
        <input
          type="search"
          aria-label="جستجوی شاگرد"
          placeholder="نام شاگرد"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          className="h-12 w-full rounded-control border border-line bg-white ps-11 pe-4 text-sm outline-none focus-visible:border-primary"
        />
      </div>
      {students.length === 0 ? (
        <p className="rounded-card bg-white p-6 text-center text-sm text-ink-2">هنوز شاگردی ندارید.</p>
      ) : (
        <ul className="flex flex-col gap-2">
          {rows.map((s) => (
            <li key={s.id}>
              <button
                type="button"
                onClick={() => onPick(s.id)}
                className="flex w-full items-center gap-3 rounded-card border border-line/70 bg-white p-3 text-start hover:bg-surface"
              >
                <PersonAvatar id={s.id} name={s.name} size={40} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[15px] font-bold text-ink">{s.name}</span>
                  <span className="block truncate text-caption font-normal text-ink-2">
                    {s.classes.map((c) => c.title).join('، ') || 'بدون کلاس'}
                  </span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

const customKey = () => `custom-${Math.random().toString(36).slice(2, 10).replace(/[^a-z0-9]/g, '') || 'x'}`;

/** «ثبت پیشرفت مهارت» (board 05): 180° arc, small steps, optional note; 100% issues a badge automatically. */
export default function ProgressEntryPage() {
  const [params, setParams] = useSearchParams();
  const studentId = params.get('student') ?? '';
  const qc = useQueryClient();
  const students = useQuery({ queryKey: coachKeys.students(), queryFn: fetchStudents });
  const progress = useQuery({ queryKey: coachKeys.progress(studentId), queryFn: () => fetchProgress(studentId), enabled: !!studentId });

  const [customs, setCustoms] = useState<SkillOption[]>([]);
  const [skillKey, setSkillKey] = useState(params.get('skill') ?? '');
  const [value, setValue] = useState<number | null>(null);
  const [note, setNote] = useState('');
  const [adding, setAdding] = useState(false);
  const [newName, setNewName] = useState('');

  const options = useMemo<SkillOption[]>(() => {
    const recorded = (progress.data ?? []).map((p) => ({ key: p.skillKey, name: p.skillName, previous: p.value, previousAt: p.updatedAt }));
    const known = new Set(recorded.map((r) => r.key));
    const catalog = SKILLS.filter((s) => !known.has(s.key)).map((s) => ({ key: s.key, name: s.name, previous: 0 }));
    return [...recorded, ...customs.filter((c) => !known.has(c.key)), ...catalog];
  }, [progress.data, customs]);

  const selected = options.find((o) => o.key === skillKey) ?? (progress.data ? options[0] : undefined);
  useEffect(() => {
    setValue(null);
  }, [selected?.key, selected?.previous]);

  const save = useMutation({
    mutationFn: () =>
      recordProgress(studentId, {
        skillKey: selected!.key,
        ...(selected!.custom ? { skillName: selected!.name } : {}),
        value: current,
        ...(note.trim() ? { note: note.trim() } : {}),
      }),
    onSuccess: (r) => {
      toast.success(`${r.skill.skillName}: ${faPercent(r.skill.value)} ثبت شد`);
      if (r.badge) toast.success(`نشان «${r.badge.title}» صادر شد`);
      setNote('');
      setCustoms((c) => c.filter((x) => x.key !== r.skill.skillKey));
      setSkillKey(r.skill.skillKey);
      qc.invalidateQueries({ queryKey: coachKeys.progress(studentId) });
      qc.invalidateQueries({ queryKey: coachKeys.student(studentId) });
      qc.invalidateQueries({ queryKey: coachKeys.dashboard() });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const student = students.data?.find((s) => s.id === studentId);

  if (!studentId) {
    return (
      <div className="mx-auto max-w-xl">
        <PageHeader title="ثبت پیشرفت" subtitle="شاگرد را انتخاب کنید." />
        {students.isLoading ? (
          <Loading />
        ) : students.isError ? (
          <LoadError error={students.error} />
        ) : (
          <StudentPicker students={students.data ?? []} onPick={(id) => setParams({ student: id })} />
        )}
      </div>
    );
  }

  const previous = selected?.previous ?? 0;
  const current = value ?? previous;
  const delta = current - previous;
  const step = (d: number) => setValue(Math.max(0, Math.min(100, current + d)));

  return (
    <div className="mx-auto max-w-xl pb-28">
      <PageHeader title="ثبت پیشرفت" back={{ to: `/coach/students/${studentId}`, label: 'بازگشت به پروفایل' }} />

      <div className="flex items-center gap-3 rounded-card border border-line/70 bg-white p-4">
        <PersonAvatar id={studentId} name={student?.name ?? '؟'} size={46} />
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[16px] font-bold text-ink">{student?.name ?? '…'}</span>
          <span className="block truncate text-caption font-normal text-ink-2">
            {[student?.classes[0]?.title, student?.belt ? `کمربند ${student.belt}` : null].filter(Boolean).join(' · ')}
          </span>
        </span>
        <Link to="/coach/progress" className="text-sm font-bold text-primary">
          تغییر
        </Link>
      </div>

      {progress.isLoading ? (
        <Loading className="min-h-60" />
      ) : progress.isError ? (
        <div className="mt-4">
          <LoadError error={progress.error} />
        </div>
      ) : (
        <>
          <h2 className="mt-5 mb-2.5 text-sm font-bold text-ink">مهارت</h2>
          <div role="group" aria-label="انتخاب مهارت" className="flex flex-wrap gap-2">
            {options.map((o) => (
              <button
                key={o.key}
                type="button"
                aria-pressed={selected?.key === o.key}
                onClick={() => setSkillKey(o.key)}
                className={cn(
                  'h-9 rounded-control border px-3 text-[13px] font-semibold transition-colors',
                  selected?.key === o.key ? 'border-primary bg-primary-50 text-primary' : 'border-line bg-white text-ink hover:bg-surface',
                )}
              >
                {o.name}
              </button>
            ))}
            <button
              type="button"
              onClick={() => setAdding((v) => !v)}
              className="h-9 rounded-control border border-dashed border-line bg-white px-3 text-[13px] font-semibold text-ink"
            >
              + مهارت
            </button>
          </div>
          {adding && (
            <div className="mt-3 flex gap-2">
              <div className="flex-1">
                <label htmlFor="new-skill" className="sr-only">
                  نام مهارت جدید
                </label>
                <Input id="new-skill" value={newName} onChange={(e) => setNewName(e.target.value)} placeholder="مثلاً بالانس روی دست" maxLength={60} />
              </div>
              <Button
                type="button"
                size="lg"
                variant="outline"
                disabled={newName.trim().length < 2}
                onClick={() => {
                  const opt = { key: customKey(), name: newName.trim(), previous: 0, custom: true };
                  setCustoms((c) => [...c, opt]);
                  setSkillKey(opt.key);
                  setNewName('');
                  setAdding(false);
                }}
              >
                افزودن مهارت
              </Button>
            </div>
          )}

          {selected && (
            <div className="mt-4 rounded-card border border-line/70 bg-white p-5">
              <div className="flex justify-center">
                <SkillArc
                  value={current}
                  size={230}
                  label={selected.name}
                  sublabel={
                    selected.previousAt ? `قبلی ${faPercent(previous)} · ${faDate(selected.previousAt)}` : 'اولین ثبت این مهارت'
                  }
                />
              </div>
              <div className="mt-5 flex items-center gap-3 rounded-control bg-surface p-2">
                <Button type="button" variant="outline" size="icon-lg" aria-label="کاهش" onClick={() => step(-1)} disabled={current <= 0}>
                  <Minus aria-hidden="true" />
                </Button>
                <div className="flex-1 text-center">
                  <div className={cn('text-[20px] font-black', delta > 0 ? 'text-success' : delta < 0 ? 'text-danger' : 'text-ink')}>
                    {delta === 0 ? '۰٪' : `${faNum(Math.abs(delta))}٪${delta > 0 ? '+' : '−'}`}
                  </div>
                  <div className="text-caption font-normal text-ink-2">تغییر این جلسه</div>
                </div>
                <Button type="button" size="icon-lg" aria-label="افزایش" onClick={() => step(1)} disabled={current >= 100}>
                  <Plus aria-hidden="true" />
                </Button>
              </div>
              <input
                type="range"
                min={0}
                max={100}
                value={current}
                onChange={(e) => setValue(Number(e.target.value))}
                aria-label="مقدار پیشرفت"
                className="mt-4 w-full accent-primary"
              />
            </div>
          )}

          <label htmlFor="note" className="mt-5 mb-2 block text-sm font-bold text-ink">
            یادداشت مربی <span className="font-normal text-ink-2">(اختیاری)</span>
          </label>
          <Textarea id="note" value={note} onChange={(e) => setNote(e.target.value)} maxLength={300} rows={2} placeholder="مثلاً پای چپ کامل روی زمین. فقط ۴٪ مانده!" />

          <p className="mt-4 flex items-center gap-2 rounded-control bg-saffron-50 px-4 py-3 text-[13px] text-[#9A6400]">
            <Award className="size-4 shrink-0" aria-hidden="true" />
            با رسیدن به ۱۰۰٪، نشان دیجیتال به‌طور خودکار صادر می‌شود.
          </p>
        </>
      )}

      <div className="fixed inset-x-0 bottom-16 z-20 border-t border-line bg-white/95 p-3 backdrop-blur lg:bottom-0 lg:ms-[264px]">
        <div className="mx-auto max-w-xl">
          <Button size="lg" className="w-full" disabled={!selected || delta === 0 || save.isPending} onClick={() => save.mutate()}>
            ذخیرهٔ پیشرفت
          </Button>
        </div>
      </div>
    </div>
  );
}
