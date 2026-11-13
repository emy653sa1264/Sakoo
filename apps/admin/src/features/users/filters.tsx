import { useRef, useState } from 'react';
import { toPersianDigits } from '@sakko/web-common';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { cn } from '@/lib/utils';
import type { NamedRef } from '@/api/schemas';
import { ACCOUNT_STATUSES, type AccountStatus } from '@/api/schemas';
import { FILTER_ROLES, ROLE_LABELS, STATUS_LABELS, normalizeFa, type UserFilters } from './model';

export const CONTROL =
  'h-10 w-full rounded-md border border-input-border bg-surface px-3 text-sm text-foreground focus-visible:outline-solid focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:opacity-50';

/** Multi-select as an accessible checkbox group; `disabled` disables every box (fieldset semantics). */
export function CheckboxGroup({
  legend,
  options,
  selected,
  onChange,
  disabled,
  hint,
  loading,
  searchLabel,
  noun,
}: {
  legend: string;
  options: readonly NamedRef[];
  selected: readonly string[];
  onChange: (ids: string[]) => void;
  disabled?: boolean;
  hint?: string;
  loading?: boolean;
  /** Adds an in-memory text filter over the loaded options plus a selected summary with removable chips. */
  searchLabel?: string;
  noun?: string;
}) {
  const [term, setTerm] = useState('');
  const searchRef = useRef<HTMLInputElement>(null);
  const needle = normalizeFa(term.trim());
  const shown = searchLabel && needle ? options.filter((o) => normalizeFa(o.name).includes(needle)) : options;
  const chips = options.filter((o) => selected.includes(o.id));
  return (
    <fieldset disabled={disabled} className={cn('flex min-w-0 flex-col gap-1', disabled && 'opacity-60')}>
      <legend className="mb-1 text-sm font-medium">{legend}</legend>
      {hint ? <p className="text-xs text-muted-foreground">{hint}</p> : null}
      {loading ? <p className="text-xs text-muted-foreground">در حال بارگذاری…</p> : null}
      {searchLabel ? (
        <div className="flex flex-col gap-1">
          <Label htmlFor={`${legend}-search`} className="text-xs">
            {searchLabel}
          </Label>
          <Input ref={searchRef} id={`${legend}-search`} type="search" autoComplete="off" value={term} onChange={(e) => setTerm(e.target.value)} />
          <p aria-live="polite" className="text-xs text-foreground-secondary">
            {selected.length > 0 ? `${toPersianDigits(String(selected.length))} ${noun ?? ''} انتخاب شده` : ''}
          </p>
          {chips.length > 0 ? (
            <ul className="flex flex-wrap gap-1">
              {chips.map((o) => (
                <li key={o.id}>
                  <button
                    type="button"
                    aria-label={`حذف ${o.name}`}
                    onClick={() => {
                      onChange(selected.filter((x) => x !== o.id));
                      searchRef.current?.focus();
                    }}
                    className="inline-flex items-center gap-1 rounded-full bg-primary-soft px-2 py-0.5 text-xs text-primary-soft-foreground focus-visible:outline-solid focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
                  >
                    {o.name}
                    <span aria-hidden="true">×</span>
                  </button>
                </li>
              ))}
            </ul>
          ) : null}
        </div>
      ) : null}
      <div className="flex max-h-36 flex-col gap-1 overflow-y-auto rounded-md border border-border bg-surface p-2">
        {shown.map((o) => (
          <label key={o.id} className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={selected.includes(o.id)}
              onChange={(e) => onChange(e.target.checked ? [...selected, o.id] : selected.filter((x) => x !== o.id))}
            />
            {o.name}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

export interface UsersFiltersProps {
  filters: UserFilters;
  onProvinces: (ids: string[]) => void;
  onChange: (patch: Partial<UserFilters>) => void;
  q: string;
  onQ: (q: string) => void;
  provinces: readonly NamedRef[];
  sports: readonly NamedRef[];
  cities: readonly NamedRef[];
  citiesLoading: boolean;
}

export function UsersFilters({ filters, onProvinces, onChange, q, onQ, provinces, sports, cities, citiesLoading }: UsersFiltersProps) {
  const noProvince = filters.provinceIds.length === 0;
  return (
    <form role="search" aria-label="فیلتر کاربران" className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3" onSubmit={(e) => e.preventDefault()}>
      <div className="flex flex-col gap-1">
        <Label htmlFor="f-q">جستجو</Label>
        <Input
          id="f-q"
          type="search"
          autoComplete="off"
          placeholder="نام، کد ملی یا موبایل"
          value={q}
          maxLength={100}
          onChange={(e) => onQ(e.target.value)}
        />
      </div>
      <div className="flex flex-col gap-1">
        <Label htmlFor="f-role">نقش</Label>
        <select id="f-role" className={CONTROL} value={filters.role ?? ''} onChange={(e) => onChange({ role: e.target.value || undefined, page: 1 })}>
          <option value="">همه</option>
          {FILTER_ROLES.map((r) => (
            <option key={r} value={r}>
              {ROLE_LABELS[r]}
            </option>
          ))}
        </select>
      </div>
      <div className="flex flex-col gap-1">
        <Label htmlFor="f-status">وضعیت</Label>
        <select
          id="f-status"
          className={CONTROL}
          value={filters.status ?? ''}
          onChange={(e) => onChange({ status: (e.target.value || undefined) as AccountStatus | undefined, page: 1 })}
        >
          <option value="">همه</option>
          {ACCOUNT_STATUSES.map((s) => (
            <option key={s} value={s}>
              {STATUS_LABELS[s]}
            </option>
          ))}
        </select>
      </div>
      <CheckboxGroup legend="استان" options={provinces} selected={filters.provinceIds} onChange={onProvinces} />
      <CheckboxGroup
        legend="شهر"
        options={cities}
        selected={filters.cityIds}
        onChange={(ids) => onChange({ cityIds: ids, page: 1 })}
        disabled={noProvince}
        hint={noProvince ? 'ابتدا یک استان انتخاب کنید' : undefined}
        loading={citiesLoading}
        searchLabel="جست‌وجوی شهر"
        noun="شهر"
      />
      <CheckboxGroup legend="رشته" options={sports} selected={filters.sportIds} onChange={(ids) => onChange({ sportIds: ids, page: 1 })} />
    </form>
  );
}
