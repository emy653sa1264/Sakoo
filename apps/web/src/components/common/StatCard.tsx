import { TrendingDown, TrendingUp, type LucideIcon } from 'lucide-react';
import { faNum, faInt } from '@/lib/format';
import { cn } from '@/lib/utils';

export interface StatCardProps {
  icon: LucideIcon;
  label: string;
  /** Numbers are rendered with Persian digits and grouping; strings are passed through `faNum`. */
  value: number | string;
  unit?: string;
  /** Percent change vs previous period; sign decides the arrow. */
  delta?: number;
  deltaLabel?: string;
  tone?: 'primary' | 'success' | 'saffron' | 'danger' | 'navy';
  className?: string;
}

const ICON_TONE = {
  primary: 'bg-primary-50 text-primary',
  success: 'bg-success-50 text-success',
  saffron: 'bg-saffron-50 text-saffron',
  danger: 'bg-danger-50 text-danger',
  navy: 'bg-navy text-white',
} as const;

/** KPI tile: number first (board 01 principle «عدد، قبل از نمودار»). */
export function StatCard({ icon: Icon, label, value, unit, delta, deltaLabel, tone = 'primary', className }: StatCardProps) {
  const up = (delta ?? 0) >= 0;
  return (
    <div className={cn('rounded-card border border-line/70 bg-white p-5', className)}>
      <div className="flex items-center justify-between gap-3">
        <span className="text-sm font-medium text-ink-2">{label}</span>
        <span className={cn('grid size-10 place-items-center rounded-control', ICON_TONE[tone])}>
          <Icon className="size-5" aria-hidden="true" />
        </span>
      </div>
      <div className="mt-3 flex items-baseline gap-1.5">
        <span className="text-[28px] font-black leading-none text-ink">{typeof value === 'number' ? faInt(value) : faNum(value)}</span>
        {unit && <span className="text-sm font-medium text-ink-2">{unit}</span>}
      </div>
      {delta !== undefined && (
        <div className={cn('mt-3 inline-flex items-center gap-1 text-caption', up ? 'text-success' : 'text-danger')}>
          {up ? <TrendingUp className="size-3.5" aria-hidden="true" /> : <TrendingDown className="size-3.5" aria-hidden="true" />}
          <span>
            {faNum(`${up ? '+' : '-'}${Math.abs(delta)}`)}٪{deltaLabel ? ` ${deltaLabel}` : ''}
          </span>
        </div>
      )}
    </div>
  );
}
