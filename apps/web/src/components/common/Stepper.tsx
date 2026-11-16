import { Check } from 'lucide-react';
import { faNum } from '@/lib/format';
import { cn } from '@/lib/utils';

export interface StepperProps {
  steps: string[];
  /** Zero-based index of the current step. */
  current: number;
  /** `line` (board 01, desktop) or `bar` (board 03, compact mobile forms). */
  variant?: 'line' | 'bar';
  /** Colour of completed bar segments: board 01 uses success, board 03 forms use primary. */
  doneTone?: 'success' | 'primary';
  className?: string;
}

type StepState = 'done' | 'current' | 'upcoming';
const stateOf = (i: number, current: number): StepState => (i < current ? 'done' : i === current ? 'current' : 'upcoming');

export function Stepper({ steps, current, variant = 'line', doneTone = 'success', className }: StepperProps) {
  if (variant === 'bar') {
    return (
      <div className={cn('w-full', className)}>
        <ol className="flex gap-1.5" aria-label="مراحل">
          {steps.map((s, i) => {
            const st = stateOf(i, current);
            return (
              <li
                key={s}
                data-state={st}
                aria-current={st === 'current' ? 'step' : undefined}
                aria-label={s}
                className={cn('h-1.5 flex-1 rounded-pill', st === 'upcoming' ? 'bg-line' : st === 'done' && doneTone === 'success' ? 'bg-success' : 'bg-primary')}
              />
            );
          })}
        </ol>
        <p className={cn('mt-2 text-caption', doneTone === 'primary' ? 'font-bold text-primary' : 'text-ink-2')}>
          {`قدم ${faNum(current + 1)} از ${faNum(steps.length)}`}
          {/* A drawn bar, not «·»: a dot right after a Persian digit reads as a zero (۴ · → ۴۰). */}
          <span className="sr-only">، </span>
          <span data-separator aria-hidden="true" className="mx-2 inline-block h-3 w-px translate-y-0.5 bg-current opacity-40" />
          {steps[current] ?? ''}
        </p>
      </div>
    );
  }

  return (
    <ol className={cn('flex w-full items-center gap-1.5', className)} aria-label="مراحل">
      {steps.map((s, i) => {
        const st = stateOf(i, current);
        return (
          <li
            key={s}
            data-state={st}
            aria-current={st === 'current' ? 'step' : undefined}
            className={cn('flex items-center gap-1.5', i > 0 ? 'min-w-0 flex-1' : 'shrink-0')}
          >
            {i > 0 && (
              <span aria-hidden="true" className={cn('h-0.5 min-w-2 flex-1 rounded-pill', i <= current ? 'bg-success' : 'bg-line')} />
            )}
            <span
              className={cn(
                'grid size-7 shrink-0 place-items-center rounded-full text-[13px] font-bold',
                st === 'done' && 'bg-success text-white',
                st === 'current' && 'border-2 border-primary bg-white text-primary ring-[3px] ring-primary-50',
                st === 'upcoming' && 'border border-line bg-white text-ink-2',
              )}
            >
              {st === 'done' ? <Check className="size-4" strokeWidth={3} aria-hidden="true" /> : faNum(i + 1)}
            </span>
            <span className={cn('shrink-0 text-[13px]', st === 'current' ? 'font-bold text-ink' : 'font-medium text-ink-2')}>{s}</span>
          </li>
        );
      })}
    </ol>
  );
}
