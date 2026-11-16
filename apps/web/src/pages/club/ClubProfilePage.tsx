import { toAsciiDigits } from '@seko/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Check, Info, Loader2 } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { toast } from 'sonner';
import { Field, FormAlert } from '@/components/auth/fields';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { Textarea } from '@/components/ui/textarea';
import { saveClubProfile, sportKeys, useClubProfile, type SportClubProfile, type SportClubProfileInput } from '@/features/sport-clubs/api';
import { useCities, useDisciplines, useProvinces } from '@/lib/queries';
import { REQUIRED_LABEL } from '@/components/common/RequiredMark';
import { cn } from '@/lib/utils';

const selectClass =
  'h-12 w-full rounded-control border border-line bg-white px-3.5 text-[15px] text-ink outline-none focus:border-primary focus:ring-3 focus:ring-primary/20 disabled:bg-surface';

interface FormState {
  name: string;
  provinceId: string;
  cityId: string;
  address: string;
  phone: string;
  disciplines: string[];
  description: string;
}

const fromProfile = (p: SportClubProfile | null): FormState => ({
  name: p?.name ?? '',
  provinceId: p?.provinceId ?? '',
  cityId: p?.cityId ?? '',
  address: p?.address ?? '',
  phone: p?.phone ?? '',
  disciplines: p?.disciplines.map((d) => d.id) ?? [],
  description: p?.description ?? '',
});

function validate(f: FormState) {
  const phone = toAsciiDigits(f.phone).replace(/[\s-]/g, '');
  return {
    name: f.name.trim().length < 2 ? 'نام باشگاه را وارد کنید.' : undefined,
    provinceId: !f.provinceId ? 'استان را انتخاب کنید.' : undefined,
    cityId: !f.cityId ? 'شهر را انتخاب کنید.' : undefined,
    phone: phone && !/^0\d{9,10}$/.test(phone) ? 'شماره تماس معتبر نیست.' : undefined,
    disciplines: f.disciplines.length === 0 ? 'حداقل یک رشته را انتخاب کنید.' : undefined,
  };
}

function toInput(f: FormState): SportClubProfileInput {
  const phone = toAsciiDigits(f.phone).replace(/[\s-]/g, '');
  return {
    name: f.name.trim(),
    provinceId: f.provinceId,
    cityId: f.cityId,
    ...(f.address.trim() ? { address: f.address.trim() } : {}),
    ...(phone ? { phone } : {}),
    disciplines: f.disciplines,
    ...(f.description.trim() ? { description: f.description.trim() } : {}),
  };
}

/** `/club/profile` — create or edit the club manager's own club. */
export default function ClubProfilePage() {
  const qc = useQueryClient();
  const profile = useClubProfile();
  const provinces = useProvinces();
  const disciplines = useDisciplines();
  const [form, setForm] = useState<FormState>(fromProfile(null));
  const [touched, setTouched] = useState(false);
  const cities = useCities(form.provinceId || undefined);

  useEffect(() => {
    if (profile.data !== undefined) setForm(fromProfile(profile.data));
  }, [profile.data]);

  const save = useMutation({
    mutationFn: () => saveClubProfile(toInput(form)),
    onSuccess: (p) => {
      qc.setQueryData(sportKeys.profile, p);
      void qc.invalidateQueries({ queryKey: ['club'] });
      void qc.invalidateQueries({ queryKey: ['org'] });
      toast.success('مشخصات باشگاه ذخیره شد.');
    },
  });

  const errors = validate(form);
  const err = (k: keyof typeof errors) => (touched ? errors[k] : undefined);
  const set = <K extends keyof FormState>(k: K, v: FormState[K]) => setForm((f) => ({ ...f, [k]: v }));

  function submit(e: FormEvent) {
    e.preventDefault();
    setTouched(true);
    if (Object.values(errors).some(Boolean)) return;
    save.mutate();
  }

  if (profile.isLoading) return <Skeleton className="h-[480px] rounded-card" />;
  if (profile.error) return <FormAlert>{profile.error.message}</FormAlert>;

  return (
    <div className="space-y-5">
      <h1 className="text-[26px] leading-tight font-extrabold text-ink sm:text-h1">پروفایل باشگاه</h1>
      {profile.data === null && (
        <p className="flex items-start gap-2 rounded-card bg-primary-50 p-4 text-sm leading-7 text-ink">
          <Info className="mt-1 size-4 shrink-0 text-primary" aria-hidden="true" />
          هنوز مشخصات باشگاه را ثبت نکرده‌اید. پس از ذخیره، می‌توانید مربیان را با کد مربی دعوت کنید.
        </p>
      )}
      <form onSubmit={submit} noValidate className="max-w-[760px] space-y-5 rounded-card border border-line/70 bg-white p-5 shadow-card sm:p-7">
        <Field label="نام باشگاه" required error={err('name')}>
          {(p) => <Input {...p} value={form.name} onChange={(e) => set('name', e.target.value)} maxLength={80} />}
        </Field>
        <div className="grid gap-5 sm:grid-cols-2">
          <Field label="استان" required error={err('provinceId')}>
            {(p) => (
              <select
                {...p}
                value={form.provinceId}
                onChange={(e) => setForm((f) => ({ ...f, provinceId: e.target.value, cityId: '' }))}
                className={selectClass}
              >
                <option value="">انتخاب کنید</option>
                {provinces.data?.map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.name}
                  </option>
                ))}
              </select>
            )}
          </Field>
          <Field label="شهر" required error={err('cityId')}>
            {(p) => (
              <select {...p} value={form.cityId} onChange={(e) => set('cityId', e.target.value)} disabled={!form.provinceId} className={selectClass}>
                <option value="">انتخاب کنید</option>
                {cities.data?.map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.name}
                  </option>
                ))}
              </select>
            )}
          </Field>
        </div>
        <fieldset>
          <legend className={cn('text-sm font-bold text-ink', REQUIRED_LABEL)}>رشته‌های ورزشی</legend>
          <div className="mt-2 flex flex-wrap gap-2">
            {disciplines.data?.map((d) => {
              const on = form.disciplines.includes(d.id);
              return (
                <label
                  key={d.id}
                  className={cn(
                    'inline-flex h-10 cursor-pointer items-center gap-1.5 rounded-pill border px-4 text-sm font-semibold has-[:focus-visible]:ring-3 has-[:focus-visible]:ring-primary/30',
                    on ? 'border-primary bg-primary-50 text-primary' : 'border-line bg-white text-ink',
                  )}
                >
                  <input
                    type="checkbox"
                    className="sr-only"
                    checked={on}
                    onChange={() => set('disciplines', on ? form.disciplines.filter((x) => x !== d.id) : [...form.disciplines, d.id])}
                  />
                  {on && <Check className="size-3.5" aria-hidden="true" />}
                  {d.name}
                </label>
              );
            })}
          </div>
          {err('disciplines') && <p className="mt-2 text-[13px] text-danger">{err('disciplines')}</p>}
        </fieldset>
        <div className="grid gap-5 sm:grid-cols-2">
          <Field label="تلفن باشگاه" optional error={err('phone')}>
            {(p) => (
              <Input {...p} type="tel" inputMode="tel" dir="ltr" className="text-end" value={form.phone} onChange={(e) => set('phone', e.target.value)} maxLength={14} placeholder="۰۷۱۳۲۳۴۵۶۷۸" />
            )}
          </Field>
          <Field label="نشانی" optional>
            {(p) => <Input {...p} value={form.address} onChange={(e) => set('address', e.target.value)} maxLength={200} />}
          </Field>
        </div>
        <Field label="معرفی کوتاه" optional>
          {(p) => <Textarea {...p} value={form.description} onChange={(e) => set('description', e.target.value)} maxLength={1000} rows={4} />}
        </Field>
        {save.error && <FormAlert>{save.error.message}</FormAlert>}
        <Button type="submit" disabled={save.isPending} aria-busy={save.isPending || undefined} className="w-full sm:w-auto">
          {save.isPending && <Loader2 className="animate-spin" aria-hidden="true" />}
          ذخیرهٔ مشخصات
        </Button>
      </form>
    </div>
  );
}
