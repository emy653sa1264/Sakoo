import { ClassInput } from '@seko/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState, type FormEvent } from 'react';
import { useNavigate, useParams } from 'react-router';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  coachKeys,
  createClass,
  fetchClass,
  updateClass,
  type ClassDetail,
  type ClassInputBody,
  type ScheduleSlot,
} from '@/features/coach/api';
import { WEEKDAYS } from '@/features/coach/labels';
import { LoadError, Loading, PageHeader, Panel } from '@/features/coach/ui';
import { faNum, parseFaNumber } from '@/lib/format';
import { useDisciplines } from '@/lib/queries';
import { REQUIRED_LABEL } from '@/components/common/RequiredMark';
import { cn } from '@/lib/utils';

interface FormState {
  title: string;
  disciplineId: string;
  level: string;
  location: string;
  schedule: ScheduleSlot[];
  capacity: string;
  fee: string;
}

const EMPTY: FormState = { title: '', disciplineId: '', level: '', location: '', schedule: [], capacity: faNum(20), fee: '' };
const DEFAULT_SLOT = { start: '16:00', end: '17:30' };

const fromClass = (c: ClassDetail): FormState => ({
  title: c.title,
  disciplineId: c.disciplineId,
  level: c.level ?? '',
  location: c.location ?? '',
  schedule: c.schedule.map((s) => ({ ...s })),
  capacity: faNum(c.capacity),
  fee: faNum(c.feeToman),
});

const num = parseFaNumber;

function toBody(f: FormState): ClassInputBody {
  return {
    title: f.title.trim(),
    disciplineId: f.disciplineId,
    ...(f.level.trim() ? { level: f.level.trim() } : {}),
    ...(f.location.trim() ? { location: f.location.trim() } : {}),
    schedule: [...f.schedule].sort((a, b) => a.weekday - b.weekday),
    capacity: num(f.capacity),
    feeToman: num(f.fee),
  };
}

type Errors = Partial<Record<'title' | 'disciplineId' | 'schedule' | 'capacity' | 'feeToman' | 'level' | 'location', string>>;

function validate(body: ClassInputBody): Errors {
  const errs: Errors = {};
  if (!body.schedule.length) errs.schedule = 'دست‌کم یک روز در هفته انتخاب کنید.';
  const r = ClassInput.safeParse(body);
  if (!r.success) {
    for (const issue of r.error.issues) {
      const key = issue.path[0] as keyof Errors;
      if (errs[key]) continue;
      errs[key] =
        key === 'title'
          ? 'عنوان کلاس را وارد کنید (۲ تا ۸۰ حرف).'
          : key === 'disciplineId'
            ? 'رشتهٔ ورزشی را انتخاب کنید.'
            : key === 'capacity'
              ? 'ظرفیت باید عددی بین ۱ تا ۲۰۰ باشد.'
              : key === 'feeToman'
                ? 'شهریه را به تومان وارد کنید (عدد صحیح).'
                : key === 'schedule'
                  ? issue.message || 'ساعت‌ها را بررسی کنید.'
                  : issue.message;
    }
  }
  return errs;
}

function Field({
  id,
  label,
  error,
  children,
  hint,
  required,
}: {
  id: string;
  label: string;
  error?: string;
  hint?: string;
  required?: boolean;
  children: React.ReactNode;
}) {
  return (
    <div>
      <label htmlFor={id} className={cn('mb-2 block text-sm font-semibold text-ink', required && REQUIRED_LABEL)}>
        {label}
      </label>
      {children}
      {hint && !error && <p className="mt-1.5 text-caption font-normal text-ink-2">{hint}</p>}
      {error && (
        <p id={`${id}-err`} className="mt-1.5 text-caption text-danger">
          {error}
        </p>
      )}
    </div>
  );
}

/** Create (`/coach/classes/new`) or edit (`/coach/classes/:id/edit`) a class. */
export default function ClassFormPage() {
  const { id } = useParams();
  const editing = !!id;
  const navigate = useNavigate();
  const qc = useQueryClient();
  const disciplines = useDisciplines();
  const existing = useQuery({ queryKey: coachKeys.class(id ?? ''), queryFn: () => fetchClass(id!), enabled: editing });
  const [f, setF] = useState<FormState>(EMPTY);
  const [errors, setErrors] = useState<Errors>({});
  const [loaded, setLoaded] = useState(!editing);

  useEffect(() => {
    if (existing.data && !loaded) {
      setF(fromClass(existing.data));
      setLoaded(true);
    }
  }, [existing.data, loaded]);

  const save = useMutation({
    mutationFn: async (body: ClassInputBody) => {
      if (!editing) return createClass(body);
      const orig = toBody(fromClass(existing.data!));
      const patch: Partial<ClassInputBody> = {};
      for (const k of Object.keys(body) as (keyof ClassInputBody)[]) {
        if (JSON.stringify(body[k]) !== JSON.stringify(orig[k])) (patch as Record<string, unknown>)[k] = body[k];
      }
      if (!Object.keys(patch).length) return existing.data!;
      return updateClass(id!, patch);
    },
    onSuccess: (c) => {
      qc.invalidateQueries({ queryKey: coachKeys.all });
      toast.success(editing ? 'تغییرات کلاس ذخیره شد' : 'کلاس ساخته شد');
      navigate(`/coach/classes/${c.id}`);
    },
    onError: (e: Error) => toast.error(e.message),
  });

  if (editing && existing.isLoading) return <Loading />;
  if (editing && existing.isError) return <LoadError error={existing.error} />;

  const set = <K extends keyof FormState>(k: K, v: FormState[K]) => setF((s) => ({ ...s, [k]: v }));
  const toggleDay = (wd: number) =>
    set(
      'schedule',
      f.schedule.some((s) => s.weekday === wd)
        ? f.schedule.filter((s) => s.weekday !== wd)
        : [...f.schedule, { weekday: wd, ...(f.schedule[0] ? { start: f.schedule[0].start, end: f.schedule[0].end } : DEFAULT_SLOT) }],
    );
  const setSlot = (wd: number, k: 'start' | 'end', v: string) =>
    set(
      'schedule',
      f.schedule.map((s) => (s.weekday === wd ? { ...s, [k]: v } : s)),
    );

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const body = toBody(f);
    const errs = validate(body);
    setErrors(errs);
    if (Object.keys(errs).length) return;
    save.mutate(body);
  };

  const sorted = [...f.schedule].sort((a, b) => a.weekday - b.weekday);
  const aria = (k: keyof Errors) => (errors[k] ? { 'aria-invalid': true, 'aria-describedby': `${k}-err` } : {});

  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader
        title={editing ? 'ویرایش کلاس' : 'کلاس جدید'}
        subtitle={editing ? existing.data?.title : 'روزها و ساعت تمرین، ظرفیت و شهریهٔ ماهانه را تعیین کنید.'}
        back={{ to: editing ? `/coach/classes/${id}` : '/coach/classes', label: 'بازگشت' }}
      />
      <form onSubmit={submit} noValidate className="space-y-4 pb-24 sm:pb-0">
        <Panel title="مشخصات کلاس">
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <Field id="title" label="عنوان کلاس" required error={errors.title}>
                <Input id="title" value={f.title} onChange={(e) => set('title', e.target.value)} placeholder="مثلاً تکواندو نونهالان · گروه آ" aria-required {...aria('title')} />
              </Field>
            </div>
            <Field id="disciplineId" label="رشتهٔ ورزشی" required error={errors.disciplineId}>
              <select
                id="disciplineId"
                value={f.disciplineId}
                onChange={(e) => set('disciplineId', e.target.value)}
                className="h-12 w-full rounded-control border border-line bg-white px-3 text-base text-ink outline-none focus-visible:border-primary"
                aria-required
                {...aria('disciplineId')}
              >
                <option value="">انتخاب کنید</option>
                {disciplines.data?.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name}
                  </option>
                ))}
              </select>
            </Field>
            <Field id="level" label="سطح یا گروه سنی (اختیاری)" error={errors.level}>
              <Input id="level" value={f.level} onChange={(e) => set('level', e.target.value)} placeholder="مثلاً نونهالان" />
            </Field>
            <div className="sm:col-span-2">
              <Field id="location" label="محل برگزاری (اختیاری)" error={errors.location}>
                <Input id="location" value={f.location} onChange={(e) => set('location', e.target.value)} placeholder="مثلاً سالن شمارهٔ ۲" />
              </Field>
            </div>
          </div>
        </Panel>

        <Panel title="برنامهٔ هفتگی" subtitle="روزهای تمرین را انتخاب و ساعت هر روز را تنظیم کنید.">
          <div className="grid grid-cols-4 gap-2 sm:grid-cols-7" role="group" aria-label="روزهای تمرین">
            {WEEKDAYS.map((name, wd) => {
              const on = f.schedule.some((s) => s.weekday === wd);
              return (
                <button
                  key={name}
                  type="button"
                  aria-pressed={on}
                  onClick={() => toggleDay(wd)}
                  className={cn(
                    'h-11 rounded-control border text-[13px] font-semibold transition-colors',
                    on ? 'border-primary bg-primary text-white' : 'border-line bg-white text-ink hover:bg-surface',
                  )}
                >
                  {name}
                </button>
              );
            })}
          </div>
          {errors.schedule && (
            <p id="schedule-err" className="mt-2 text-caption text-danger">
              {errors.schedule}
            </p>
          )}
          {sorted.length > 0 && (
            <ul className="mt-4 divide-y divide-line rounded-control border border-line">
              {sorted.map((s) => (
                <li key={s.weekday} className="flex flex-wrap items-center gap-3 p-3">
                  <span className="w-20 text-sm font-bold text-ink">{WEEKDAYS[s.weekday]}</span>
                  <label className="flex items-center gap-2 text-caption text-ink-2">
                    <span className="sr-only">شروع {WEEKDAYS[s.weekday]}</span>
                    <span aria-hidden="true">از</span>
                    <input
                      type="time"
                      value={s.start}
                      onChange={(e) => setSlot(s.weekday, 'start', e.target.value)}
                      className="h-10 rounded-[10px] border border-line px-2 text-sm text-ink"
                    />
                  </label>
                  <label className="flex items-center gap-2 text-caption text-ink-2">
                    <span className="sr-only">پایان {WEEKDAYS[s.weekday]}</span>
                    <span aria-hidden="true">تا</span>
                    <input
                      type="time"
                      value={s.end}
                      onChange={(e) => setSlot(s.weekday, 'end', e.target.value)}
                      className="h-10 rounded-[10px] border border-line px-2 text-sm text-ink"
                    />
                  </label>
                </li>
              ))}
            </ul>
          )}
        </Panel>

        <Panel title="ظرفیت و شهریه">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field id="capacity" label="ظرفیت" required error={errors.capacity}>
              <Input id="capacity" inputMode="numeric" value={f.capacity} onChange={(e) => set('capacity', e.target.value)} aria-required {...aria('capacity')} />
            </Field>
            <Field id="fee" label="شهریهٔ ماهانه (تومان)" required error={errors.feeToman} hint="برای هر هنرجو در ماه">
              <Input id="fee" inputMode="numeric" value={f.fee} onChange={(e) => set('fee', e.target.value)} placeholder="مثلاً ۱۸۰۰۰۰۰" aria-required {...aria('feeToman')} />
            </Field>
          </div>
        </Panel>

        <div className="fixed inset-x-0 bottom-16 z-20 border-t border-line bg-white/95 p-3 backdrop-blur sm:static sm:border-0 sm:bg-transparent sm:p-0">
          <Button type="submit" size="lg" className="w-full sm:w-auto" disabled={save.isPending}>
            {editing ? 'ذخیرهٔ تغییرات' : 'ساخت کلاس'}
          </Button>
        </div>
      </form>
    </div>
  );
}
