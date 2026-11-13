import { useState } from 'react';
import { normalizeDigits } from '@sakko/web-common';
import { Button } from '@/components/ui/button';
import { FOCUS_RING } from '@/lib/ui';
import { cn } from '@/lib/utils';
import { FieldShell, SelectField, TextField, type Option } from './controls';
import { fieldId, passwordStrength, type CommonField, type CommonValues, type Errors } from './model';
import { filterByName, useCities, useProvinces, useSports } from './useGeo';

export interface CommonStepProps {
  values: CommonValues;
  password: string;
  passwordConfirm: string;
  errors: Errors<CommonField>;
  onChange: (patch: Partial<CommonValues>) => void;
  onPassword: (v: string) => void;
  onPasswordConfirm: (v: string) => void;
  onNext: () => void;
}

const STRENGTH_STYLE = ['', 'text-danger-soft-foreground', 'text-warning-soft-foreground', 'text-success-soft-foreground'] as const;

export function CommonFieldsStep(p: CommonStepProps) {
  const { values: v, errors } = p;
  const [show, setShow] = useState(false);
  const [citySearch, setCitySearch] = useState('');
  const provinces = useProvinces();
  const cities = useCities(v.provinceId);
  const sports = useSports();
  const strength = passwordStrength(p.password);

  // The selected city stays listed even when the search hides it, so the select never shows a blank selection.
  const allCities = cities.data ?? [];
  const visible = filterByName(allCities, citySearch);
  const selectedCity = allCities.find((c) => c.id === v.cityId);
  const cityOptions: Option[] = selectedCity && !visible.includes(selectedCity) ? [selectedCity, ...visible] : visible;
  const noMatch = !!citySearch.trim() && visible.length === 0;

  const loadFailed = provinces.isError || sports.isError || cities.isError;
  const retry = () => {
    void provinces.refetch();
    void sports.refetch();
    if (v.provinceId) void cities.refetch();
  };

  return (
    <form
      method="post"
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        p.onNext();
      }}
      className="flex flex-col gap-4"
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <TextField name="firstName" label="نام" value={v.firstName} error={errors.firstName} autoComplete="given-name" maxLength={50} onChange={(x) => p.onChange({ firstName: x })} />
        <TextField name="lastName" label="نام خانوادگی" value={v.lastName} error={errors.lastName} autoComplete="family-name" maxLength={50} onChange={(x) => p.onChange({ lastName: x })} />
      </div>
      <TextField
        name="nationalId"
        label="کد ملی"
        ltr
        inputMode="numeric"
        value={v.nationalId}
        error={errors.nationalId}
        maxLength={20}
        onChange={(x) => p.onChange({ nationalId: normalizeDigits(x) })}
      />
      <TextField
        name="birthDate"
        label="تاریخ تولد (شمسی)"
        hint="نمونه: ۱۳۸۰/۰۱/۱۵"
        ltr
        inputMode="numeric"
        autoComplete="bday"
        placeholder="1380/01/15"
        value={v.birthDate}
        error={errors.birthDate}
        maxLength={12}
        onChange={(x) => p.onChange({ birthDate: normalizeDigits(x) })}
      />

      <fieldset aria-describedby={errors.gender ? `${fieldId('gender')}-error` : undefined} className="flex flex-col gap-2">
        <legend className="mb-1 text-sm font-medium">جنسیت</legend>
        <div className="flex gap-6">
          {(
            [
              ['male', 'مرد'],
              ['female', 'زن'],
            ] as const
          ).map(([val, label], i) => (
            <label key={val} className="flex min-h-11 items-center gap-2 text-sm">
              <input
                id={i === 0 ? fieldId('gender') : undefined}
                type="radio"
                name="gender"
                value={val}
                checked={v.gender === val}
                aria-invalid={!!errors.gender}
                onChange={() => p.onChange({ gender: val })}
                className={cn('size-5', FOCUS_RING)}
              />
              {label}
            </label>
          ))}
        </div>
        {errors.gender ? (
          <p id={`${fieldId('gender')}-error`} role="alert" className="text-sm text-danger-soft-foreground">
            {errors.gender}
          </p>
        ) : null}
      </fieldset>

      <TextField
        name="mobile"
        label="شمارهٔ موبایل"
        ltr
        type="tel"
        inputMode="numeric"
        autoComplete="tel"
        placeholder="09123456789"
        value={v.mobile}
        error={errors.mobile}
        maxLength={20}
        onChange={(x) => p.onChange({ mobile: normalizeDigits(x) })}
      />

      <FieldShell id={fieldId('password')} label="رمز عبور" hint="حداقل ۸ نویسه، شامل حرف انگلیسی و رقم" error={errors.password}>
        {(c) => (
          <div className="flex gap-2">
            <input
              {...c}
              name="password"
              type={show ? 'text' : 'password'}
              dir="ltr"
              autoComplete="new-password"
              maxLength={128}
              value={p.password}
              onChange={(e) => p.onPassword(e.target.value)}
              className="h-10 w-full min-w-0 rounded-md border border-input-border bg-surface px-3 text-start text-sm text-foreground focus-visible:outline-solid focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary aria-invalid:border-danger"
            />
            <button
              type="button"
              aria-pressed={show}
              onClick={() => setShow((s) => !s)}
              className={cn('min-h-10 shrink-0 rounded-md border border-input-border bg-surface px-3 text-sm text-foreground', FOCUS_RING)}
            >
              نمایش رمز عبور
            </button>
          </div>
        )}
      </FieldShell>
      <p aria-live="polite" className={cn('-mt-2 text-sm', STRENGTH_STYLE[strength.level])}>
        {strength.label ? `قدرت رمز عبور: ${strength.label}` : ''}
      </p>
      <TextField
        name="passwordConfirm"
        label="تکرار رمز عبور"
        ltr
        type={show ? 'text' : 'password'}
        autoComplete="new-password"
        maxLength={128}
        value={p.passwordConfirm}
        error={errors.passwordConfirm}
        onChange={p.onPasswordConfirm}
      />

      <SelectField
        name="provinceId"
        label="استان"
        placeholder="انتخاب استان"
        value={v.provinceId}
        options={provinces.data ?? []}
        disabled={provinces.isPending}
        error={errors.provinceId}
        onChange={(id) => {
          setCitySearch('');
          p.onChange({ provinceId: id, cityId: '' });
        }}
      />
      <div className="flex flex-col gap-2">
        <TextField
          name="citySearch"
          id="reg-city-search"
          label="جست‌وجوی شهر"
          optional
          value={citySearch}
          onChange={setCitySearch}
          placeholder="بخشی از نام شهر"
        />
        <SelectField
          name="cityId"
          label="شهر"
          placeholder={!v.provinceId ? 'ابتدا استان را انتخاب کنید' : cities.isPending ? 'در حال بارگذاری…' : 'انتخاب شهر'}
          value={v.cityId}
          options={cityOptions}
          disabled={!v.provinceId || cities.isPending}
          error={errors.cityId}
          hint={noMatch ? 'شهری با این نام پیدا نشد' : undefined}
          onChange={(id) => p.onChange({ cityId: id })}
        />
      </div>
      <SelectField
        name="sportId"
        label="رشتهٔ ورزشی"
        placeholder="انتخاب رشته"
        value={v.sportId}
        options={sports.data ?? []}
        disabled={sports.isPending}
        error={errors.sportId}
        onChange={(id) => p.onChange({ sportId: id })}
      />

      {loadFailed ? (
        <div role="alert" className="flex flex-col gap-2 rounded-md bg-danger-soft p-3 text-sm text-danger-soft-foreground">
          <p>بارگذاری فهرست استان، شهر یا رشته ناموفق بود.</p>
          <button type="button" onClick={retry} className={cn('min-h-10 self-start rounded-md border border-input-border bg-surface px-3 text-foreground', FOCUS_RING)}>
            تلاش دوباره
          </button>
        </div>
      ) : null}
      <Button type="submit">ادامه</Button>
    </form>
  );
}
