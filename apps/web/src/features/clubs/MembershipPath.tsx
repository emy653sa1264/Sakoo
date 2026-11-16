import { Check, X } from 'lucide-react';
import { cn } from '@/lib/utils';
import type { PathStep } from './steps';

const CIRCLE: Record<PathStep['state'], string> = {
  done: 'bg-success text-white',
  current: 'border-2 border-primary bg-white text-primary ring-4 ring-primary-50',
  upcoming: 'border border-line bg-white text-ink-2/70',
  failed: 'bg-danger text-white',
};

const STATE_LABEL: Record<PathStep['state'], string> = {
  done: 'انجام شد',
  current: 'مرحلهٔ فعلی',
  upcoming: 'مرحلهٔ بعد',
  failed: 'ناموفق',
};

/**
 * Board 07 «مسیر عضویت و گواهی»: six steps, horizontal from md up, vertical on phones.
 * State is carried by icon + colour + an sr-only label (never colour alone).
 */
export function MembershipPath({ steps, className }: { steps: PathStep[]; className?: string }) {
  return (
    <ol className={cn('grid gap-0 md:grid-cols-6', className)} aria-label="مسیر عضویت و گواهی">
      {steps.map((s, i) => {
        const Icon = s.state === 'done' ? Check : s.state === 'failed' ? X : s.icon;
        return (
          <li
            key={s.key}
            data-state={s.state}
            aria-current={s.state === 'current' ? 'step' : undefined}
            className="relative flex items-start gap-3 pb-5 last:pb-0 md:flex-col md:items-center md:gap-2.5 md:pb-0 md:text-center"
          >
            {i < steps.length - 1 && (
              <span
                aria-hidden="true"
                className={cn(
                  'absolute start-[19px] top-10 bottom-0 w-0.5 md:start-1/2 md:top-5 md:bottom-auto md:h-0.5 md:w-full',
                  s.state === 'done' ? 'bg-success' : 'bg-line',
                )}
              />
            )}
            <span className={cn('relative z-10 grid size-10 shrink-0 place-items-center rounded-full', CIRCLE[s.state])}>
              <Icon className="size-[18px]" strokeWidth={s.state === 'done' ? 3 : 2} aria-hidden="true" />
            </span>
            <span className="min-w-0 pt-1 md:pt-0">
              <span
                className={cn(
                  'block text-sm font-bold',
                  s.state === 'current' ? 'text-primary' : s.state === 'failed' ? 'text-danger' : s.state === 'upcoming' ? 'text-ink-2' : 'text-ink',
                )}
              >
                {s.title}
                <span className="sr-only">{` (${STATE_LABEL[s.state]})`}</span>
              </span>
              <span dir="auto" className="mt-1 block text-[12px] text-ink-2">
                {s.sub}
              </span>
            </span>
          </li>
        );
      })}
    </ol>
  );
}
