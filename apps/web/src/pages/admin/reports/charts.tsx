import type { ApplicantRole, RegistrationStatus } from '@seko/shared';
import { ROLE_LABEL, ROLE_ORDER, STATUS_LONG } from '@/features/admin/labels';
import { faInt } from '@/lib/format';
import { cn } from '@/lib/utils';

/**
 * Vertical bars per Jalali month (CSS only, like the board 04/06 bars). In RTL the oldest month sits on the
 * right; the latest month is solid primary, the rest light.
 */
export function MonthBars({
  data,
  format,
  className,
}: {
  data: { key: string; label: string; value: number }[];
  format: (n: number) => string;
  className?: string;
}) {
  const max = Math.max(1, ...data.map((d) => d.value));
  const last = data.length - 1;
  const dense = data.length > 12;
  // Dense series (a 30-day daily chart on a phone) label about six ticks, in full, instead of truncating every other one.
  const step = dense ? Math.ceil(data.length / 6) : 1;
  return (
    <div className={cn('w-full', className)}>
      <ul className="flex h-[200px] items-end gap-1 border-b border-line sm:gap-2">
        {data.map((d, i) => (
          <li key={d.key} className="flex h-full min-w-0 flex-1 flex-col items-center justify-end" aria-label={`${d.label}: ${format(d.value)}`}>
            {!dense && (
              <span className="mb-1 max-w-full truncate text-[10px] font-bold text-ink sm:text-[11px]" aria-hidden="true">
                {d.value ? format(d.value) : ''}
              </span>
            )}
            <span
              title={`${d.label}: ${format(d.value)}`}
              className={cn('block w-full max-w-[34px] rounded-t-[6px]', i === last ? 'bg-primary' : 'bg-[#AAB1F4]')}
              style={{ height: `${d.value === 0 ? 0 : Math.max(2, (d.value / max) * 100)}%` }}
            />
          </li>
        ))}
      </ul>
      <ul className="mt-2 flex gap-1 sm:gap-2" aria-hidden="true">
        {data.map((d, i) => (
          <li key={d.key} className={cn('min-w-0 flex-1 text-center text-[10px] text-ink-2 sm:text-[11px]', dense ? 'overflow-visible whitespace-nowrap' : 'truncate')}>
            {i % step ? '' : d.label.split(' ')[0]}
          </li>
        ))}
      </ul>
    </div>
  );
}

const STATUS_STYLE: { status: RegistrationStatus; cls: string }[] = [
  { status: 'approved', cls: 'bg-success' },
  { status: 'pending', cls: 'bg-warning' },
  { status: 'correction_required', cls: 'bg-saffron' },
  { status: 'rejected', cls: 'bg-danger' },
];

/** Registrations per role, stacked by status (board 06 «ثبت‌نام‌های این هفته» bars). */
export function RoleStatusBars({ byRoleStatus }: { byRoleStatus: Partial<Record<ApplicantRole, Partial<Record<RegistrationStatus, number>>>> }) {
  const totals = ROLE_ORDER.map((r) => Object.values(byRoleStatus[r] ?? {}).reduce((s, n) => s + (n ?? 0), 0));
  const max = Math.max(1, ...totals);
  return (
    <div>
      <ul className="space-y-3.5">
        {ROLE_ORDER.map((role, i) => (
          <li key={role} className="grid grid-cols-[84px_1fr_40px] items-center gap-3 text-sm">
            <span className="font-semibold text-ink">{ROLE_LABEL[role]}</span>
            <span className="h-3.5 overflow-hidden rounded-pill bg-surface" role="presentation">
              <span className="flex h-full overflow-hidden rounded-pill" style={{ width: `${totals[i] === 0 ? 0 : Math.max(4, (totals[i] / max) * 100)}%` }}>
              {STATUS_STYLE.map(({ status, cls }) => {
                const n = byRoleStatus[role]?.[status] ?? 0;
                return n ? <span key={status} className={cls} style={{ width: `${(n / totals[i]) * 100}%` }} title={`${STATUS_LONG[status]}: ${faInt(n)}`} /> : null;
              })}
              </span>
            </span>
            <span className="text-end font-bold text-ink" aria-label={`${ROLE_LABEL[role]}: ${faInt(totals[i])}`}>
              {faInt(totals[i])}
            </span>
          </li>
        ))}
      </ul>
      <ul className="mt-4 flex flex-wrap gap-x-4 gap-y-1.5 text-[12px] text-ink-2">
        {STATUS_STYLE.map(({ status, cls }) => (
          <li key={status} className="inline-flex items-center gap-1.5">
            <span className={cn('size-2.5 rounded-full', cls)} aria-hidden="true" />
            {STATUS_LONG[status]}
          </li>
        ))}
      </ul>
    </div>
  );
}
