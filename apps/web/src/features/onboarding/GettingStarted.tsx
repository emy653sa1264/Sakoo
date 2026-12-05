import type { OnboardingDto, OnboardingRole } from '@seko/shared';
import { useQuery } from '@tanstack/react-query';
import { Check } from 'lucide-react';
import { Link } from 'react-router';
import { Button } from '@/components/ui/button';
import { Progress } from '@/components/ui/progress';
import { api } from '@/lib/api';
import { faNum } from '@/lib/format';
import { cn } from '@/lib/utils';

/** «شروع کار»: checklist with a progress bar and one button for the next step; gone once everything is done. */
export function GettingStarted({ role }: { role: OnboardingRole }) {
  const q = useQuery({ queryKey: ['onboarding', role], queryFn: () => api<OnboardingDto>(`/onboarding/${role}`) });
  const steps = q.data?.steps;
  const next = steps?.find((s) => !s.done);
  if (!steps || !next) return null;
  const done = steps.filter((s) => s.done).length;
  const percent = Math.round((done / steps.length) * 100);
  return (
    <section aria-label="شروع کار" className="rounded-card border border-primary/30 bg-white p-5 shadow-card">
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-[17px] font-extrabold text-ink">شروع کار</h2>
        <span className="text-sm font-bold text-primary">{faNum(done)} از {faNum(steps.length)} · {faNum(percent)}٪</span>
      </div>
      <Progress value={percent} aria-label="پیشرفت شروع کار" className="mt-3" />
      <ol className="mt-4 grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
        {steps.map((s, i) => (
          <li key={s.key}>
            <Link
              to={s.to}
              aria-current={s.key === next.key ? 'step' : undefined}
              className={cn('flex h-full items-center gap-2.5 rounded-control border p-3 text-sm', s.key === next.key ? 'border-primary bg-primary-50' : 'border-line')}
            >
              <span className={cn('grid size-6 shrink-0 place-items-center rounded-full text-[12px] font-bold', s.done ? 'bg-success text-white' : 'border border-line bg-white text-ink-2')}>
                {s.done ? <Check className="size-3.5" strokeWidth={3} aria-label="انجام شد" /> : faNum(i + 1)}
              </span>
              <span className={s.done ? 'text-ink-2 line-through' : 'font-bold text-ink'}>{s.label}</span>
            </Link>
          </li>
        ))}
      </ol>
      <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-ink-2">قدم بعدی: {next.hint}</p>
        <Button asChild><Link to={next.to}>{next.action}</Link></Button>
      </div>
    </section>
  );
}

/** A labelled progress bar for anything counted in steps. */
export function ProgressLine({ done, total, label }: { done: number; total: number; label: string }) {
  const percent = total ? Math.min(100, Math.round((done / total) * 100)) : 0;
  return (
    <div>
      <div className="mb-1.5 flex justify-between gap-3 text-sm">
        <span className="text-ink-2">{label}: {faNum(Math.min(done, total))} از {faNum(total)}</span>
        <span className="font-bold text-ink">{faNum(percent)}٪</span>
      </div>
      <Progress value={percent} aria-label={label} indicatorClassName={percent === 100 ? 'bg-success' : undefined} />
    </div>
  );
}
