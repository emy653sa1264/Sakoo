import { toJalali } from '@seko/shared';
import { useQuery } from '@tanstack/react-query';
import { FileText } from 'lucide-react';
import type { ReactNode } from 'react';
import { EmptyState } from '@/components/common/EmptyState';
import { LoadError, Loading } from '@/features/coach/ui';
import { api } from '@/lib/api';
import { faNum, faPercent } from '@/lib/format';
import { isNoProfile, NoClubProfile } from './NoClubProfile';

/** A read-only report page: title, optional filter, one request, and its empty state. */
export function Report<T>({
  title,
  subtitle,
  path,
  query,
  filter,
  isEmpty,
  empty,
  children,
}: {
  title: string;
  subtitle: string;
  path: string;
  query?: Record<string, string | number>;
  filter?: ReactNode;
  isEmpty?: (d: T) => boolean;
  empty?: string;
  children: (d: T) => ReactNode;
}) {
  const q = useQuery({ queryKey: ['report', path, query], queryFn: () => api<T>(path, { query }) });
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-[26px] leading-tight font-extrabold text-ink sm:text-h1">{title}</h1>
          <p className="mt-1 text-sm text-ink-2">{subtitle}</p>
        </div>
        {filter}
      </div>
      {q.isLoading ? (
        <Loading className="min-h-40" />
      ) : isNoProfile(q.error) ? (
        <NoClubProfile />
      ) : q.data === undefined ? (
        <LoadError error={q.error} />
      ) : isEmpty?.(q.data) ? (
        <EmptyState className="bg-white" icon={FileText} title={empty ?? 'هنوز چیزی ثبت نشده است'} />
      ) : (
        children(q.data)
      )}
    </div>
  );
}

/** Plain table that scrolls inside its own card on a phone. `rows`: a stable key and one cell per heading. */
export function DataTable({ label, heads, rows }: { label: string; heads: string[]; rows: { key: string; cells: ReactNode[] }[] }) {
  return (
    <div className="overflow-x-auto rounded-card border border-line/70 bg-white shadow-card">
      <table aria-label={label} className="w-full text-sm text-ink">
        <thead className="bg-surface text-ink-2">
          <tr>{heads.map((h) => <th key={h} scope="col" className="px-4 py-3 text-start font-bold whitespace-nowrap">{h}</th>)}</tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.key} className="border-t border-line">
              {r.cells.map((c, i) => (i ? <td key={i} className="px-4 py-3 whitespace-nowrap">{c}</td> : <th key={i} scope="row" className="min-w-36 px-4 py-3 text-start font-bold">{c}</th>))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export const percentOrDash = (n: number | null) => (n === null ? '—' : faPercent(n));

const selectCls = 'h-11 rounded-control border border-line bg-white px-3 text-sm text-ink outline-none focus:border-primary';

export function Select<V extends string | number>({ label, value, options, onChange }: { label: string; value: V; options: readonly (readonly [V, string])[]; onChange: (v: V) => void }) {
  return (
    <label className="flex items-center gap-2 text-sm font-semibold text-ink">
      {label}
      <select aria-label={label} className={selectCls} value={value} onChange={(e) => onChange(options.find(([v]) => String(v) === e.target.value)![0])}>
        {options.map(([v, text]) => <option key={v} value={v}>{text}</option>)}
      </select>
    </label>
  );
}

const MONTHS = ['فروردین', 'اردیبهشت', 'خرداد', 'تیر', 'مرداد', 'شهریور', 'مهر', 'آبان', 'آذر', 'دی', 'بهمن', 'اسفند'];
/** The last twelve Jalali months; the value is how many months ago. */
export function MonthSelect({ value, onChange }: { value: number; onChange: (back: number) => void }) {
  const { y, m } = toJalali(new Date(Date.now() + 3.5 * 3_600_000).toISOString().slice(0, 10));
  const options = Array.from({ length: 12 }, (_, back) => {
    const n = y * 12 + (m - 1) - back;
    return [back, `${MONTHS[n % 12]} ${faNum(String(Math.floor(n / 12)))}`] as const;
  });
  return <Select label="ماه" value={value} options={options} onChange={onChange} />;
}
