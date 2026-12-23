import { toAsciiDigits, type ApplicantRole } from '@seko/shared';
import { Check, Search } from 'lucide-react';
import { useState } from 'react';
import { Field, MobileInput } from '@/components/auth/fields';
import { JalaliDateInput } from '@/components/common/JalaliDateInput';
import { REQUIRED_LABEL } from '@/components/common/RequiredMark';
import { SearchableSelect } from '@/components/common/SearchableSelect';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { faNum } from '@/lib/format';
import { useCities, useDisciplines, useProvinces, type NamedItem } from '@/lib/queries';
import { FIELD_LABEL, infoFieldsOf, RELATION_LABEL, type Draft } from '@/lib/registration';
import { cn } from '@/lib/utils';
import { SuggestDiscipline, type SuggestedDiscipline } from './SuggestDiscipline';

export const MAX_DISCIPLINES = 3;
const CHIPS_COLLAPSED = 5;

const toOptions = (items: NamedItem[] | undefined) => (items ?? []).map((i) => ({ value: i.id, label: i.name }));

export interface InfoFieldsProps {
  role: ApplicantRole;
  draft: Draft;
  errors: Record<string, string>;
  onChange: (patch: Partial<Draft>) => void;
  /** Name and national id verified on an earlier role: shown read-only (still readable and focusable). */
  identityLocked?: boolean;
  /** Already on the account: only support can correct it. */
  birthDateLocked?: boolean;
}

export const IDENTITY_LOCKED_HINT =
  'این اطلاعات از نقش‌های قبلی شما آمده و قابل تغییر نیست؛ برای اصلاح با پشتیبانی در ارتباط باشید.';
const LOCKED_INPUT = 'bg-surface text-ink-2';
const IDENTITY = new Set(['firstName', 'lastName']);

/** Board 03 «اطلاعات پایه»: the non-file fields of a role's form. Shared by the wizard and the correction page. */
export function InfoFields({ role, draft, errors, onChange, identityLocked, birthDateLocked }: InfoFieldsProps) {
  const fields = new Set(infoFieldsOf(role, draft));
  const text = (name: 'firstName' | 'lastName' | 'studentName' | 'organizationName' | 'position' | 'storeName', autoComplete?: string) => {
    const locked = identityLocked && IDENTITY.has(name);
    return (
      <Field label={FIELD_LABEL[name]} required error={errors[name]}>
        {(p) => (
          <Input
            {...p}
            autoComplete={autoComplete}
            readOnly={locked}
            className={cn(locked && LOCKED_INPUT)}
            value={draft[name]}
            onChange={(e) => onChange({ [name]: e.target.value })}
          />
        )}
      </Field>
    );
  };

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 gap-3">
        {text('firstName', 'given-name')}
        {text('lastName', 'family-name')}
      </div>
      <Field
        label={FIELD_LABEL.nationalId}
        required
        error={errors.nationalId}
        hint={identityLocked ? IDENTITY_LOCKED_HINT : undefined}
      >
        {(p) => (
          <Input
            {...p}
            inputMode="numeric"
            dir="ltr"
            maxLength={10}
            readOnly={identityLocked}
            className={cn('text-end', identityLocked && LOCKED_INPUT)}
            value={faNum(draft.nationalId)}
            onChange={(e) => onChange({ nationalId: toAsciiDigits(e.target.value).replace(/\D/g, '').slice(0, 10) })}
          />
        )}
      </Field>

      {fields.has('birthDate') && (
        <Field label={FIELD_LABEL.birthDate} required error={errors.birthDate} hint={birthDateLocked ? 'برای اصلاح تاریخ تولد با پشتیبانی در ارتباط باشید.' : 'سال/ماه/روز، مثل ۱۳۹۲/۰۴/۰۷'}>
          {(p) => <JalaliDateInput {...p} years={[-100, 0]} readOnly={birthDateLocked} value={draft.birthDate} onChange={(birthDate) => onChange({ birthDate })} />}
        </Field>
      )}
      {fields.has('guardianMobile') && (
        <div className="space-y-4 rounded-card border border-primary/30 bg-primary-50/50 p-4">
          <p className="text-sm leading-7 text-ink">چون زیر ۱۸ سال هستید، شماره و رضایت پدر یا مادر لازم است. بعداً خریدها و ثبت‌نام‌های شما را هم آن‌ها تأیید می‌کنند.</p>
          <Field label={FIELD_LABEL.guardianMobile} required error={errors.guardianMobile}>
            {(p) => <MobileInput {...p} value={faNum(draft.guardianMobile)} onChange={(e) => onChange({ guardianMobile: toAsciiDigits(e.target.value) })} />}
          </Field>
          <div>
            <label className="flex items-start gap-3 text-sm leading-7 text-ink">
              <Checkbox
                checked={draft.guardianConsent}
                onCheckedChange={(v) => onChange({ guardianConsent: v === true })}
                aria-invalid={errors.guardianConsent ? true : undefined}
                aria-required
                className="mt-1 size-5 bg-white"
              />
              <span className={REQUIRED_LABEL}>پدر یا مادرم از این ثبت‌نام خبر دارد و با آن موافق است.</span>
            </label>
            {errors.guardianConsent && <p className="mt-1 text-[13px] text-danger">{errors.guardianConsent}</p>}
          </div>
        </div>
      )}
      {fields.has('relation') && (
        <fieldset role="radiogroup" aria-required="true" className="space-y-2">
          <legend className={cn('text-sm font-bold text-ink', REQUIRED_LABEL)}>{FIELD_LABEL.relation}</legend>
          <div className="grid grid-cols-2 gap-3">
            {(Object.keys(RELATION_LABEL) as (keyof typeof RELATION_LABEL)[]).map((r) => (
              <label
                key={r}
                className={cn(
                  'flex h-12 cursor-pointer items-center justify-center gap-2 rounded-control border text-sm font-bold transition-colors',
                  draft.relation === r ? 'border-primary bg-primary-50 text-primary' : 'border-line text-ink',
                )}
              >
                <input type="radio" name="relation" className="sr-only" checked={draft.relation === r} onChange={() => onChange({ relation: r })} />
                {RELATION_LABEL[r]}
              </label>
            ))}
          </div>
          {errors.relation && <p className="text-[13px] text-danger">{errors.relation}</p>}
        </fieldset>
      )}
      {fields.has('studentName') && text('studentName')}
      {fields.has('disciplineId') && (
        <DisciplineSelect
          value={draft.disciplineId}
          extra={draft.customDisciplines}
          error={errors.disciplineId}
          onChange={(v) => onChange({ disciplineId: v })}
          onAdded={(d) => onChange({ disciplineId: d.id, customDisciplines: withCustom(draft.customDisciplines, d) })}
        />
      )}
      {fields.has('organizationName') && text('organizationName', 'organization')}
      {fields.has('position') && text('position', 'organization-title')}
      {fields.has('storeName') && text('storeName', 'organization')}
      {fields.has('storeDescription') && (
        <Field label={FIELD_LABEL.storeDescription} optional error={errors.storeDescription} hint="چه محصولاتی می‌فروشید؟ (حداکثر ۱۰۰۰ حرف)">
          {(p) => <Textarea {...p} rows={3} maxLength={1000} value={draft.storeDescription} onChange={(e) => onChange({ storeDescription: e.target.value })} />}
        </Field>
      )}
      {fields.has('disciplines') && (
        <DisciplineChips
          value={draft.disciplines}
          extra={draft.customDisciplines}
          error={errors.disciplines}
          onChange={(v) => onChange({ disciplines: v })}
          onAdded={(d) =>
            onChange({
              disciplines: draft.disciplines.includes(d.id) ? draft.disciplines : [...draft.disciplines, d.id],
              customDisciplines: withCustom(draft.customDisciplines, d),
            })
          }
        />
      )}
      {fields.has('provinceId') && (
        <LocationFields
          provinceId={draft.provinceId}
          cityId={draft.cityId}
          errors={errors}
          onChange={onChange}
        />
      )}
    </div>
  );
}

/** The public list plus this user's own suggestions (which are not public until approved). */
function useDisciplineOptions(extra: NamedItem[] = []) {
  const q = useDisciplines();
  const list = q.data ?? [];
  return { ...q, data: [...list, ...extra.filter((e) => !list.some((d) => d.id === e.id))] };
}

/** Remembers a suggested sport in the draft (only new, still-pending ones need remembering). */
const withCustom = (list: NamedItem[] = [], d: SuggestedDiscipline): NamedItem[] =>
  !d.pending || list.some((x) => x.id === d.id) ? list : [...list, { id: d.id, name: d.name }];

function DisciplineSelect({
  value,
  extra,
  error,
  onChange,
  onAdded,
}: {
  value: string;
  extra?: NamedItem[];
  error?: string;
  onChange: (v: string) => void;
  onAdded: (d: SuggestedDiscipline) => void;
}) {
  const { data } = useDisciplineOptions(extra);
  return (
    <div className="space-y-2">
    <Field label={FIELD_LABEL.disciplineId} required error={error}>
      {(p) => (
        <SearchableSelect
          id={p.id}
          invalid={!!error}
          required
          label={FIELD_LABEL.disciplineId}
          options={toOptions(data)}
          value={value || undefined}
          onChange={onChange}
          placeholder="انتخاب رشته"
          searchPlaceholder="جستجوی رشته"
        />
      )}
    </Field>
    <SuggestDiscipline onAdded={onAdded} />
    </div>
  );
}

/** Toggle chips, at most three (board 03). */
function DisciplineChips({
  value,
  extra,
  error,
  onChange,
  onAdded,
}: {
  value: string[];
  extra?: NamedItem[];
  error?: string;
  onChange: (v: string[]) => void;
  onAdded: (d: SuggestedDiscipline) => void;
}) {
  const { data, isLoading } = useDisciplineOptions(extra);
  const [expanded, setExpanded] = useState(false);
  const all = data ?? [];
  // Keep selected ones visible when collapsed.
  const shown = expanded || all.length <= CHIPS_COLLAPSED + 1 ? all : all.filter((d, i) => i < CHIPS_COLLAPSED || value.includes(d.id));
  const full = value.length >= MAX_DISCIPLINES;
  const toggle = (id: string) => onChange(value.includes(id) ? value.filter((v) => v !== id) : [...value, id]);

  return (
    <fieldset className="space-y-3">
      <legend className={cn('text-sm font-bold text-ink', REQUIRED_LABEL)}>
        {FIELD_LABEL.disciplines}
        <span className="ms-1 text-xs font-normal text-ink-2">(تا {faNum(MAX_DISCIPLINES)} رشته)</span>
      </legend>
      <div className="flex flex-wrap gap-2">
        {isLoading && <span className="text-sm text-ink-2">در حال بارگذاری…</span>}
        {shown.map((d) => {
          const on = value.includes(d.id);
          return (
            <button
              key={d.id}
              type="button"
              aria-pressed={on}
              disabled={!on && full}
              onClick={() => toggle(d.id)}
              className={cn(
                'inline-flex h-10 items-center gap-1.5 rounded-control border px-3.5 text-sm font-bold transition-colors disabled:opacity-40',
                on ? 'border-primary bg-primary-50 text-primary' : 'border-line bg-white text-ink hover:border-primary/40',
              )}
            >
              {on && <Check className="size-3.5" aria-hidden="true" />}
              {d.name}
            </button>
          );
        })}
        {shown.length < all.length && (
          <button
            type="button"
            onClick={() => setExpanded(true)}
            className="inline-flex h-10 items-center gap-1.5 rounded-control border border-line px-3.5 text-sm font-bold text-ink"
          >
            <Search className="size-3.5" aria-hidden="true" />
            بیشتر
          </button>
        )}
      </div>
      {error && <p className="text-[13px] text-danger">{error}</p>}
      <SuggestDiscipline onAdded={onAdded} disabled={full} />
    </fieldset>
  );
}

export function LocationFields({
  provinceId,
  cityId,
  errors,
  onChange,
}: {
  provinceId: string;
  cityId: string;
  errors: Record<string, string>;
  onChange: (patch: Partial<Draft>) => void;
}) {
  const provinces = useProvinces();
  const cities = useCities(provinceId || undefined);
  return (
    <div className="grid grid-cols-2 gap-3">
      <Field label={FIELD_LABEL.provinceId} required error={errors.provinceId}>
        {(p) => (
          <SearchableSelect
            id={p.id}
            invalid={!!errors.provinceId}
            required
            label={FIELD_LABEL.provinceId}
            options={toOptions(provinces.data)}
            value={provinceId || undefined}
            onChange={(v) => v !== provinceId && onChange({ provinceId: v, cityId: '' })}
            placeholder="انتخاب استان"
            searchPlaceholder="جستجوی استان"
          />
        )}
      </Field>
      <Field label={FIELD_LABEL.cityId} required error={errors.cityId}>
        {(p) => (
          <SearchableSelect
            id={p.id}
            invalid={!!errors.cityId}
            required
            label={FIELD_LABEL.cityId}
            options={toOptions(cities.data)}
            value={cityId || undefined}
            onChange={(v) => onChange({ cityId: v })}
            placeholder={provinceId ? 'انتخاب شهر' : 'اول استان'}
            searchPlaceholder="جستجوی شهر"
            disabled={!provinceId}
          />
        )}
      </Field>
    </div>
  );
}
