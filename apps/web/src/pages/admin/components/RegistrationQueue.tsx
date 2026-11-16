import type { ApplicantRole } from '@seko/shared';
import { ChevronDown, ChevronLeft, ChevronRight, Filter, Inbox, RotateCw } from 'lucide-react';
import type { ReactNode } from 'react';
import { StatusBadge } from '@/components/common/StatusBadge';
import { EmptyState } from '@/components/common/EmptyState';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { PAGE_SIZE } from '@/features/admin/api';
import { ROLE_ICON, ROLE_LABEL, ROLE_ORDER, ROW_STATUS_LABEL, STATUS_TABS } from '@/features/admin/labels';
import type { NamedItem, QueueFilters, RegistrationList, RegistrationRow } from '@/features/admin/types';
import { faInt, faNum } from '@/lib/format';
import { cn } from '@/lib/utils';

const AVATAR_TONES = [
  'from-[#7B86F2] to-[#3A47E8]',
  'from-[#F6C453] to-[#E8A317]',
  'from-[#5FD3B1] to-[#12A07B]',
  'from-[#F38B8F] to-[#E5484D]',
  'from-[#A9B0D6] to-[#4B5578]',
];

export function Initials({ id, name, className }: { id: string; name: string; className?: string }) {
  const tone = AVATAR_TONES[[...id].reduce((a, c) => a + c.charCodeAt(0), 0) % AVATAR_TONES.length];
  return (
    <span
      aria-hidden="true"
      className={cn('grid size-10 shrink-0 place-items-center rounded-full bg-gradient-to-br text-[15px] font-bold text-white', tone, className)}
    >
      {name.trim().charAt(0)}
    </span>
  );
}

/** Pill-shaped native select showing «label: value» (board 06 filter chips). */
function FilterPill({
  label,
  value,
  options,
  onChange,
  allLabel = 'همه',
  icon,
}: {
  label: string;
  value?: string;
  options: { value: string; label: string }[];
  onChange: (v: string) => void;
  allLabel?: string;
  icon?: ReactNode;
}) {
  const current = options.find((o) => o.value === value)?.label ?? allLabel;
  return (
    <label
      className={cn(
        'relative inline-flex h-10 shrink-0 items-center gap-1.5 rounded-control border bg-white px-3.5 text-[13px] font-semibold text-ink focus-within:ring-3 focus-within:ring-primary/25',
        value ? 'border-primary/60 bg-primary-50' : 'border-line',
      )}
    >
      {icon}
      <span aria-hidden="true">
        {label}: {current}
      </span>
      <select
        aria-label={label}
        value={value ?? ''}
        onChange={(e) => onChange(e.target.value)}
        className="absolute inset-0 cursor-pointer appearance-none opacity-0"
      >
        <option value="">{allLabel}</option>
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </label>
  );
}

function Docs({ r }: { r: RegistrationRow }) {
  if (!r.docsRequired) return <span className="text-ink-2">—</span>;
  const short = r.docsProvided < r.docsRequired;
  return (
    <span className={cn('font-medium', short ? 'font-bold text-danger' : 'text-ink')}>
      {faNum(`${r.docsProvided} از ${r.docsRequired}`)}
    </span>
  );
}

function Waiting({ hours }: { hours: number }) {
  const label = hours < 1 ? 'کمتر از ۱ ساعت' : hours >= 72 ? `${faInt(Math.floor(hours / 24))} روز` : `${faInt(hours)} ساعت`;
  return <span className={cn(hours >= 48 ? 'font-bold text-warning' : 'text-ink')}>{label}</span>;
}

function RoleCell({ role }: { role: ApplicantRole }) {
  const Icon = ROLE_ICON[role];
  return (
    <span className="inline-flex items-center gap-1.5 text-ink">
      <Icon className="size-4 text-ink-2" aria-hidden="true" />
      {ROLE_LABEL[role]}
    </span>
  );
}

const GRID = 'md:grid md:grid-cols-[minmax(0,1.7fr)_minmax(0,1.15fr)_minmax(0,0.8fr)_minmax(0,0.6fr)_minmax(0,0.85fr)_minmax(0,1fr)] md:items-center md:gap-3';

function Row({ r, selected, onSelect }: { r: RegistrationRow; selected: boolean; onSelect: () => void }) {
  // One set of cells: a wrapped flex row on mobile (name + status, then a meta line), a table grid from md up.
  const meta = 'order-4 text-caption text-ink-2 md:order-none md:text-sm';
  return (
    <li>
      <button
        type="button"
        onClick={onSelect}
        aria-current={selected ? 'true' : undefined}
        className={cn(
          'relative flex w-full flex-wrap items-center gap-x-3 gap-y-2 py-3.5 ps-[68px] pe-4 md:px-4 text-start text-sm transition-colors hover:bg-surface/70 focus-visible:z-10 focus-visible:outline-2 focus-visible:outline-primary md:py-3',
          GRID,
          selected && 'bg-primary-50 hover:bg-primary-50',
        )}
      >
        {selected && <span className="absolute inset-y-0 end-0 w-[3px] bg-primary" aria-hidden="true" />}
        <span className="order-1 flex min-w-0 flex-1 items-center gap-3 md:order-none">
          <Initials id={r.id} name={r.name} className="absolute start-4 top-3.5 md:static" />
          <span className="min-w-0 flex-1">
            <span className="block truncate font-bold text-ink">{r.name}</span>
            <span className="mt-0.5 block text-caption text-ink-2">کد پیگیری {faNum(r.trackingCode)}</span>
          </span>
        </span>
        <span className="order-3 basis-full md:hidden" aria-hidden="true" />
        <span className={meta}>
          <RoleCell role={r.role} />
        </span>
        <span className={cn(meta, 'truncate md:text-ink')}>{r.city || '—'}</span>
        <span className={meta}>
          <span className="md:hidden">مدارک </span>
          <Docs r={r} />
        </span>
        <span className={meta}>
          <Waiting hours={r.waitingHours} />
        </span>
        <span className="order-2 md:order-none">
          <StatusBadge status={r.status} label={ROW_STATUS_LABEL[r.status]} />
        </span>
      </button>
    </li>
  );
}

export interface RegistrationQueueProps {
  filters: QueueFilters;
  onFilters: (patch: Partial<Record<keyof QueueFilters, string | number | undefined>>) => void;
  data?: RegistrationList;
  loading: boolean;
  error?: Error | null;
  onRetry: () => void;
  selectedId?: string;
  onSelect: (id: string) => void;
  provinces: NamedItem[];
  disciplines: NamedItem[];
  className?: string;
}

/** Board 06 queue card: status tabs with counts, filter chips, sort, rows, pagination. */
export function RegistrationQueue({
  filters,
  onFilters,
  data,
  loading,
  error,
  onRetry,
  selectedId,
  onSelect,
  provinces,
  disciplines,
  className,
}: RegistrationQueueProps) {
  const pages = Math.max(1, Math.ceil((data?.total ?? 0) / PAGE_SIZE));
  const toOpt = (xs: NamedItem[]) => xs.map((x) => ({ value: x.id, label: x.name }));

  return (
    <section aria-label="صف درخواست‌ها" className={cn('overflow-hidden rounded-card border border-line/70 bg-white shadow-card', className)}>
      <div role="tablist" aria-label="وضعیت" className="flex gap-1 overflow-x-auto border-b border-line px-3 pt-2 [scrollbar-width:none] sm:px-5">
        {STATUS_TABS.map((t) => {
          const active = filters.status === t.status;
          const n = data?.counts[t.status];
          return (
            <button
              key={t.status}
              role="tab"
              type="button"
              aria-selected={active}
              onClick={() => onFilters({ status: t.status === 'pending' ? undefined : t.status })}
              className={cn(
                'relative flex h-12 shrink-0 items-center gap-2 px-3 text-sm font-semibold whitespace-nowrap transition-colors',
                active ? 'text-ink' : 'text-ink-2 hover:text-ink',
              )}
            >
              {t.label}
              {n !== undefined && (
                <span
                  className={cn(
                    'grid h-5 min-w-6 place-items-center rounded-pill px-1.5 text-[11px] font-bold',
                    active ? 'bg-primary text-white' : 'bg-surface text-ink-2',
                  )}
                >
                  {faInt(n)}
                </span>
              )}
              {active && <span className="absolute inset-x-1 -bottom-px h-[3px] rounded-t bg-primary" aria-hidden="true" />}
            </button>
          );
        })}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-4 sm:px-5">
        <div className="flex flex-wrap items-center gap-2">
          <FilterPill
            label="نقش"
            value={filters.role}
            icon={<Filter className="size-3.5 text-ink-2" aria-hidden="true" />}
            options={ROLE_ORDER.map((r) => ({ value: r, label: ROLE_LABEL[r] }))}
            onChange={(v) => onFilters({ role: v })}
          />
          <FilterPill label="استان" value={filters.provinceId} options={toOpt(provinces)} onChange={(v) => onFilters({ provinceId: v })} />
          <FilterPill label="رشته" value={filters.disciplineId} options={toOpt(disciplines)} onChange={(v) => onFilters({ disciplineId: v })} />
        </div>
        <label className="relative inline-flex h-10 items-center gap-2 rounded-control border border-line bg-white px-3.5 text-[13px] font-semibold text-ink focus-within:ring-3 focus-within:ring-primary/25">
          <span aria-hidden="true">{filters.sort === 'newest' ? 'جدیدترین اول' : 'قدیمی‌ترین اول'}</span>
          <ChevronDown className="size-4 text-ink-2" aria-hidden="true" />
          <select
            aria-label="ترتیب"
            value={filters.sort}
            onChange={(e) => onFilters({ sort: e.target.value === 'newest' ? 'newest' : undefined })}
            className="absolute inset-0 cursor-pointer appearance-none opacity-0"
          >
            <option value="oldest">قدیمی‌ترین اول</option>
            <option value="newest">جدیدترین اول</option>
          </select>
        </label>
      </div>

      <div className={cn('hidden border-b border-line px-4 pb-2.5 text-[13px] font-medium text-ink-2', GRID)} aria-hidden="true">
        <span>متقاضی</span>
        <span>نقش</span>
        <span>محل</span>
        <span>مدارک</span>
        <span>زمان انتظار</span>
        <span>وضعیت</span>
      </div>

      {loading ? (
        <ul aria-busy="true" aria-label="در حال بارگذاری" className="divide-y divide-line">
          {Array.from({ length: 5 }, (_, i) => (
            <li key={i} className="flex items-center gap-3 px-4 py-4">
              <Skeleton className="size-10 rounded-full" />
              <Skeleton className="h-4 w-40" />
            </li>
          ))}
        </ul>
      ) : error ? (
        <div className="px-5 py-10 text-center">
          <p className="text-sm text-danger">{error.message}</p>
          <Button variant="outline" size="sm" className="mt-3" onClick={onRetry}>
            <RotateCw aria-hidden="true" />
            تلاش دوباره
          </Button>
        </div>
      ) : !data?.items.length ? (
        <EmptyState
          className="m-4 border-line"
          icon={Inbox}
          title="درخواستی پیدا نشد"
          description={filters.q || filters.role || filters.provinceId || filters.disciplineId ? 'فیلترها یا عبارت جستجو را تغییر دهید.' : 'صف این وضعیت خالی است.'}
        />
      ) : (
        <ul className="divide-y divide-line">
          {data.items.map((r) => (
            <Row key={r.id} r={r} selected={r.id === selectedId} onSelect={() => onSelect(r.id)} />
          ))}
        </ul>
      )}

      {pages > 1 && (
        <nav aria-label="صفحه‌بندی" className="flex items-center justify-between gap-3 border-t border-line px-4 py-3 text-sm text-ink-2 sm:px-5">
          <span>
            صفحهٔ {faInt(filters.page)} از {faInt(pages)}
          </span>
          <div className="flex gap-2">
            <Button
              variant="outline"
              size="icon-sm"
              aria-label="صفحهٔ قبل"
              disabled={filters.page <= 1}
              onClick={() => onFilters({ page: filters.page - 1 })}
            >
              <ChevronRight aria-hidden="true" />
            </Button>
            <Button
              variant="outline"
              size="icon-sm"
              aria-label="صفحهٔ بعد"
              disabled={filters.page >= pages}
              onClick={() => onFilters({ page: filters.page + 1 })}
            >
              <ChevronLeft aria-hidden="true" />
            </Button>
          </div>
        </nav>
      )}
    </section>
  );
}
