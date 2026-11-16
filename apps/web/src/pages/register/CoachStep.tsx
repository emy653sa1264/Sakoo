import { toAsciiDigits } from '@seko/shared';
import { BadgeCheck, Filter, Search, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Field } from '@/components/auth/fields';
import { EmptyState } from '@/components/common/EmptyState';
import { SearchableSelect } from '@/components/common/SearchableSelect';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { faNum } from '@/lib/format';
import { publicFileUrl } from '@/lib/public-files';
import { nameOf, useCoachSearch, useDisciplines, useProvinces, type CoachHit } from '@/lib/queries';
import type { Draft } from '@/lib/registration';
import { cn } from '@/lib/utils';

const AVATAR_TONES = ['from-[#8C95F5] to-[#3D4BE0]', 'from-[#F6C454] to-[#E6A21A]', 'from-[#6FD6B4] to-[#1E9E78]', 'from-[#F59AA0] to-[#D9434E]'];
const toneOf = (id: string) => AVATAR_TONES[[...id].reduce((s, c) => s + c.charCodeAt(0), 0) % AVATAR_TONES.length];

/** Approved coach photo from the public files endpoint; the board-03 gradient circle when absent or broken. */
function CoachPhoto({ fileId, tone }: { fileId?: string; tone: string }) {
  const [failed, setFailed] = useState(false);
  if (fileId && !failed) {
    return <img src={publicFileUrl(fileId)} alt="" loading="lazy" onError={() => setFailed(true)} className="size-12 shrink-0 rounded-full bg-surface object-cover" />;
  }
  return <span aria-hidden="true" className={cn('size-12 shrink-0 rounded-full bg-gradient-to-b', tone)} />;
}

function useDebounced<T>(value: T, ms = 300): T {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setV(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return v;
}

export interface CoachStepProps {
  draft: Draft;
  error?: string;
  onChange: (patch: Partial<Draft>) => void;
  mode: 'search' | 'code';
  onModeChange: (m: 'search' | 'code') => void;
}

/** Board 03 «یافتن مربی»: search approved coaches by name (with filters) or enter a 4-digit code. */
export function CoachStep({ draft, error, onChange, mode, onModeChange }: CoachStepProps) {
  const [q, setQ] = useState('');
  const [showFilters, setShowFilters] = useState(false);
  const [disciplineId, setDisciplineId] = useState('');
  const [provinceId, setProvinceId] = useState('');
  const disciplines = useDisciplines();
  const provinces = useProvinces();
  const debouncedQ = useDebounced(q.trim());
  const params = { q: debouncedQ || undefined, disciplineId: disciplineId || undefined, provinceId: provinceId || undefined };
  const active = debouncedQ.length >= 2 || !!disciplineId || !!provinceId;
  const search = useCoachSearch(params, mode === 'search' && active);

  const choose = (c: CoachHit) => onChange({ coachCode: c.coachCode, coach: { name: c.name, code: c.coachCode } });

  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-[22px] font-extrabold text-ink">مربی خود را پیدا کنید</h2>
        <p className="mt-2 text-sm text-ink-2">کد مربی را ندارید؟ با نام یا شهر جستجو کنید.</p>
      </div>

      <div role="tablist" aria-label="روش یافتن مربی" className="grid grid-cols-2 gap-1 rounded-control border border-line bg-white p-1">
        {(
          [
            ['search', 'جستجوی مربی'],
            ['code', 'وارد کردن کد'],
          ] as const
        ).map(([m, label]) => (
          <button
            key={m}
            type="button"
            role="tab"
            aria-selected={mode === m}
            onClick={() => onModeChange(m)}
            className={cn('h-10 rounded-[10px] text-sm font-bold transition-colors', mode === m ? 'bg-primary text-white' : 'text-ink-2 hover:text-ink')}
          >
            {label}
          </button>
        ))}
      </div>

      {mode === 'code' ? (
        <Field label="کد مربی" error={error} hint="کد ۴ رقمی را از مربی خود بگیرید.">
          {(p) => (
            <Input
              {...p}
              inputMode="numeric"
              dir="ltr"
              maxLength={4}
              className="text-center text-lg font-bold tracking-[0.4em]"
              value={faNum(draft.coach ? '' : draft.coachCode)}
              onChange={(e) => onChange({ coachCode: toAsciiDigits(e.target.value).replace(/\D/g, '').slice(0, 4), coach: undefined })}
            />
          )}
        </Field>
      ) : (
        <>
          <div className="relative">
            <Input
              type="search"
              aria-label="جستجوی مربی"
              placeholder="نام مربی"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              className="ps-11"
            />
            <Search className="pointer-events-none absolute start-4 top-1/2 size-4 -translate-y-1/2 text-ink-2" aria-hidden="true" />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {disciplineId && (
              <FilterChip label={nameOf(disciplines.data, disciplineId)} onClear={() => setDisciplineId('')} />
            )}
            {provinceId && <FilterChip label={nameOf(provinces.data, provinceId)} onClear={() => setProvinceId('')} />}
            <button
              type="button"
              aria-expanded={showFilters}
              onClick={() => setShowFilters((s) => !s)}
              className="inline-flex h-9 items-center gap-1.5 rounded-control border border-line px-3 text-[13px] font-bold text-ink"
            >
              <Filter className="size-3.5" aria-hidden="true" />
              فیلتر
            </button>
          </div>
          {showFilters && (
            <div className="grid grid-cols-2 gap-3">
              <SearchableSelect
                label="فیلتر رشته"
                placeholder="رشته"
                options={(disciplines.data ?? []).map((d) => ({ value: d.id, label: d.name }))}
                value={disciplineId || undefined}
                onChange={setDisciplineId}
              />
              <SearchableSelect
                label="فیلتر استان"
                placeholder="استان"
                options={(provinces.data ?? []).map((d) => ({ value: d.id, label: d.name }))}
                value={provinceId || undefined}
                onChange={setProvinceId}
              />
            </div>
          )}

          {error && <p className="text-[13px] text-danger">{error}</p>}

          {!active ? (
            <p className="rounded-card border border-dashed border-line bg-white p-4 text-center text-sm text-ink-2">حداقل دو حرف از نام مربی را بنویسید یا فیلتر بگذارید.</p>
          ) : search.isLoading ? (
            <div className="space-y-3" aria-hidden="true">
              <Skeleton className="h-[72px] rounded-card" />
              <Skeleton className="h-[72px] rounded-card" />
            </div>
          ) : search.isError ? (
            <p role="alert" className="text-sm text-danger">
              {search.error.message}
            </p>
          ) : !search.data?.length ? (
            <EmptyState icon={Search} title="مربی‌ای پیدا نشد" description="نام را کوتاه‌تر بنویسید یا کد مربی را وارد کنید." />
          ) : (
            <ul className="space-y-3" aria-label="نتایج جستجوی مربی">
              {search.data.map((c) => {
                const on = draft.coach?.code === c.coachCode;
                return (
                  <li key={c.userId}>
                    <label
                      className={cn(
                        'flex cursor-pointer items-center gap-3 rounded-card border p-3 transition-colors',
                        on ? 'border-primary bg-primary-50' : 'border-line bg-white hover:border-primary/40',
                      )}
                    >
                      <input type="radio" name="coach" className="sr-only" checked={on} onChange={() => choose(c)} aria-label={`${c.name}، کد ${faNum(c.coachCode)}`} />
                      <CoachPhoto fileId={c.photoFileId} tone={toneOf(c.userId)} />
                      <span className="min-w-0 flex-1">
                        <span className="block font-bold text-ink">{c.name}</span>
                        <span className="mt-0.5 block truncate text-[13px] text-ink-2">
                          {[c.disciplines.join('، '), c.city, `کد ${faNum(c.coachCode)}`].filter(Boolean).join(' · ')}
                        </span>
                      </span>
                      {c.verified && (
                        <span className="inline-flex shrink-0 items-center gap-1 rounded-pill bg-success-50 px-2.5 py-1 text-xs font-bold text-success">
                          <BadgeCheck className="size-3.5" aria-hidden="true" />
                          تأییدشده
                        </span>
                      )}
                    </label>
                  </li>
                );
              })}
            </ul>
          )}
        </>
      )}
    </div>
  );
}

function FilterChip({ label, onClear }: { label: string; onClear: () => void }) {
  return (
    <span className="inline-flex h-9 items-center gap-1 rounded-control border border-primary bg-primary-50 ps-3 pe-1 text-[13px] font-bold text-primary">
      {label}
      <button type="button" onClick={onClear} aria-label={`حذف فیلتر ${label}`} className="grid size-7 place-items-center rounded-full">
        <X className="size-3.5" aria-hidden="true" />
      </button>
    </span>
  );
}
