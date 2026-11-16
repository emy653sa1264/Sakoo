import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, ClipboardList, Plus } from 'lucide-react';
import { useState } from 'react';
import { useNavigate } from 'react-router';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { coachKeys, createProgram, fetchTemplates, type ProgramCreateBody } from '@/features/coach/api';
import { LoadError, Loading, PageHeader } from '@/features/coach/ui';
import { faInt, parseFaNumber } from '@/lib/format';
import { useDisciplines } from '@/lib/queries';
import { REQUIRED_LABEL } from '@/components/common/RequiredMark';
import { cn } from '@/lib/utils';

const BLANK = '__blank__';

/** «برنامهٔ تمرینی جدید» (board 05): pick a federation-based template or start blank. */
export default function ProgramNewPage() {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const templates = useQuery({ queryKey: coachKeys.templates(), queryFn: () => fetchTemplates() });
  const disciplines = useDisciplines();
  const [discipline, setDiscipline] = useState<string | null>(null);
  const [picked, setPicked] = useState<string | null>(null);
  const [blank, setBlank] = useState({ title: '', disciplineId: '', weeks: '8', sessionsPerWeek: '3' });

  const create = useMutation({
    mutationFn: (body: ProgramCreateBody) => createProgram(body),
    onSuccess: (p) => {
      qc.invalidateQueries({ queryKey: coachKeys.programs() });
      toast.success('برنامه ساخته شد');
      navigate(`/coach/programs/${p.id}`);
    },
    onError: (e: Error) => toast.error(e.message),
  });

  if (templates.isLoading) return <Loading />;
  if (templates.isError) return <LoadError error={templates.error} />;
  const list = templates.data ?? [];
  const tabs = [...new Map(list.map((t) => [t.disciplineId, t.disciplineName])).entries()];
  const active = discipline ?? tabs[0]?.[0] ?? null;
  const shown = list.filter((t) => !active || t.disciplineId === active);
  const chosen = list.find((t) => t.id === picked);
  const n = parseFaNumber;
  const blankValid =
    blank.title.trim().length >= 2 &&
    !!blank.disciplineId &&
    n(blank.weeks) >= 1 &&
    n(blank.weeks) <= 52 &&
    n(blank.sessionsPerWeek) >= 1 &&
    n(blank.sessionsPerWeek) <= 7;

  return (
    <div className="mx-auto max-w-2xl pb-28">
      <PageHeader title="برنامهٔ تمرینی جدید" back={{ to: '/coach/programs', label: 'بازگشت به برنامه‌ها' }} className="mb-3" />
      <div className="mb-5 flex gap-2" aria-hidden="true">
        <span className="h-1.5 flex-1 rounded-pill bg-primary" />
        <span className={cn('h-1.5 flex-1 rounded-pill', picked ? 'bg-primary' : 'bg-line')} />
      </div>
      <h2 className="text-[22px] font-extrabold text-ink">از کدام قالب شروع کنیم؟</h2>
      <p className="mt-1 text-sm text-ink-2">قالب‌ها بر اساس سرفصل‌های رسمی فدراسیون‌ها تنظیم شده و بعداً قابل ویرایش‌اند.</p>

      {tabs.length > 1 && (
        <div role="group" aria-label="رشته" className="mt-4 flex flex-wrap gap-2">
          {tabs.map(([id, name]) => (
            <button
              key={id}
              type="button"
              aria-pressed={active === id}
              onClick={() => setDiscipline(id)}
              className={cn(
                'h-9 rounded-control border px-4 text-[13px] font-semibold',
                active === id ? 'border-primary bg-primary-50 text-primary' : 'border-line bg-white text-ink',
              )}
            >
              {name}
            </button>
          ))}
        </div>
      )}

      <div role="radiogroup" aria-label="قالب برنامه" className="mt-4 flex flex-col gap-3">
        {shown.map((t) => {
          const on = picked === t.id;
          return (
            <button
              key={t.id}
              type="button"
              role="radio"
              aria-checked={on}
              onClick={() => setPicked(t.id)}
              className={cn(
                'flex items-center gap-3 rounded-card border p-4 text-start transition-colors',
                on ? 'border-primary bg-primary-50' : 'border-line/70 bg-white hover:bg-surface',
              )}
            >
              <span className={cn('grid size-11 shrink-0 place-items-center rounded-control', on ? 'bg-primary text-white' : 'bg-surface text-ink-2')}>
                <ClipboardList className="size-5" aria-hidden="true" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-[15px] font-bold text-ink">{t.title}</span>
                <span className="block text-caption font-normal text-ink-2">
                  {faInt(t.weeks)} هفته · {faInt(t.sessionsPerWeek)} جلسه در هفته · {t.level}
                </span>
              </span>
              {on && <Check className="size-5 shrink-0 text-primary" aria-hidden="true" />}
            </button>
          );
        })}
        <button
          type="button"
          role="radio"
          aria-checked={picked === BLANK}
          onClick={() => setPicked(BLANK)}
          className={cn(
            'flex items-center gap-3 rounded-card border border-dashed p-4 text-start',
            picked === BLANK ? 'border-primary bg-primary-50' : 'border-line bg-white hover:bg-surface',
          )}
        >
          <span className="grid size-11 shrink-0 place-items-center rounded-control bg-surface text-ink-2">
            <Plus className="size-5" aria-hidden="true" />
          </span>
          <span>
            <span className="block text-[15px] font-bold text-ink">برنامهٔ خالی</span>
            <span className="block text-caption font-normal text-ink-2">از صفر بسازید</span>
          </span>
        </button>
      </div>

      {picked === BLANK && (
        <div className="mt-4 grid gap-4 rounded-card border border-line/70 bg-white p-5 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <label htmlFor="p-title" className={cn('mb-2 block text-sm font-semibold text-ink', REQUIRED_LABEL)}>
              عنوان برنامه
            </label>
            <Input id="p-title" aria-required value={blank.title} onChange={(e) => setBlank({ ...blank, title: e.target.value })} maxLength={80} />
          </div>
          <div className="sm:col-span-2">
            <label htmlFor="p-disc" className={cn('mb-2 block text-sm font-semibold text-ink', REQUIRED_LABEL)}>
              رشتهٔ ورزشی
            </label>
            <select
              id="p-disc" aria-required
              value={blank.disciplineId}
              onChange={(e) => setBlank({ ...blank, disciplineId: e.target.value })}
              className="h-12 w-full rounded-control border border-line bg-white px-3 text-base text-ink"
            >
              <option value="">انتخاب کنید</option>
              {disciplines.data?.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="p-weeks" className={cn('mb-2 block text-sm font-semibold text-ink', REQUIRED_LABEL)}>
              طول دوره (هفته)
            </label>
            <Input id="p-weeks" aria-required inputMode="numeric" value={blank.weeks} onChange={(e) => setBlank({ ...blank, weeks: e.target.value })} />
          </div>
          <div>
            <label htmlFor="p-spw" className={cn('mb-2 block text-sm font-semibold text-ink', REQUIRED_LABEL)}>
              جلسه در هفته
            </label>
            <Input id="p-spw" aria-required inputMode="numeric" value={blank.sessionsPerWeek} onChange={(e) => setBlank({ ...blank, sessionsPerWeek: e.target.value })} />
          </div>
        </div>
      )}

      <div className="fixed inset-x-0 bottom-16 z-20 border-t border-line bg-white/95 p-3 backdrop-blur lg:bottom-0 lg:ms-[264px]">
        <div className="mx-auto max-w-2xl">
          {picked === BLANK ? (
            <Button
              size="lg"
              className="w-full"
              disabled={!blankValid || create.isPending}
              onClick={() =>
                create.mutate({
                  title: blank.title.trim(),
                  disciplineId: blank.disciplineId,
                  weeks: n(blank.weeks),
                  sessionsPerWeek: n(blank.sessionsPerWeek),
                  items: [],
                })
              }
            >
              ساخت برنامهٔ خالی
            </Button>
          ) : (
            <Button size="lg" className="w-full" disabled={!chosen || create.isPending} onClick={() => chosen && create.mutate({ templateId: chosen.id })}>
              {chosen ? `استفاده از قالب ${chosen.title}` : 'یک قالب انتخاب کنید'}
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}
