import { CompetitionInput, GenderLabels, WeightModelLabels, WeightModels, type CompetitionDto } from '@seko/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Loader2, Plus, X } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { toast } from 'sonner';
import { Field, FormAlert } from '@/components/auth/fields';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { Textarea } from '@/components/ui/textarea';
import { compKeys, createCompetition, fetchManagedOne, patchCompetition } from '@/features/competitions/api';
import { parseFaNumber } from '@/lib/format';
import { useCities, useDisciplines, useProvinces } from '@/lib/queries';
import { selectClass, useManageBase } from '../parts';

interface AgeRow { key: string; name: string; minAge: string; maxAge: string }
interface WeightRow { key: string; name: string; gender: string; ageGroup: string; minWeight: string; maxWeight: string }
interface FormState {
  title: string; sportId: string; provinceId: string; cityId: string; venue: string; address: string;
  eventDate: string; deadline: string; capacity: string; fee: string; description: string;
  genders: ('male' | 'female')[]; ageGroups: AgeRow[]; weightClasses: WeightRow[];
  weightModel: string; weighInRequired: boolean; autoPublishResults: boolean; splitBySkill: boolean;
}
const empty: FormState = {
  title: '', sportId: '', provinceId: '', cityId: '', venue: '', address: '', eventDate: '', deadline: '', capacity: '', fee: '0', description: '',
  genders: ['male', 'female'], ageGroups: [{ key: 'open', name: 'آزاد', minAge: '8', maxAge: '' }], weightClasses: [],
  weightModel: 'fixed', weighInRequired: true, autoPublishResults: true, splitBySkill: false,
};

/** Tehran-local `YYYY-MM-DDTHH:mm` of an ISO instant, and back (Tehran is UTC+03:30, no DST since 2022). */
const OFFSET = 3.5 * 3600_000;
const toLocal = (iso: string) => new Date(Date.parse(iso) + OFFSET).toISOString().slice(0, 16);
const fromLocal = (s: string) => (s ? new Date(Date.parse(`${s}:00Z`) - OFFSET).toISOString() : '');
const num = (s: string) => (s.trim() === '' ? undefined : parseFaNumber(s));

const fromDto = (c: CompetitionDto): FormState => ({
  title: c.title, sportId: c.sportId, provinceId: c.provinceId, cityId: c.cityId, venue: c.venue, address: c.address ?? '', eventDate: c.eventDate,
  deadline: toLocal(c.registrationDeadline), capacity: String(c.capacity), fee: String(c.fee), description: c.description, genders: c.genders,
  ageGroups: c.ageGroups.map((g) => ({ key: g.key, name: g.name, minAge: String(g.minAge), maxAge: g.maxAge === undefined ? '' : String(g.maxAge) })),
  weightClasses: c.weightClasses.map((w) => ({ key: w.key, name: w.name, gender: w.gender, ageGroup: w.ageGroup, minWeight: w.minWeight === undefined ? '' : String(w.minWeight), maxWeight: w.maxWeight === undefined ? '' : String(w.maxWeight) })),
  weightModel: c.rules.weightModel, weighInRequired: c.rules.weighInRequired, autoPublishResults: c.rules.autoPublishResults, splitBySkill: c.rules.splitBySkill,
});

export const toInput = (f: FormState) => ({
  title: f.title, sportId: f.sportId, provinceId: f.provinceId, cityId: f.cityId, venue: f.venue,
  ...(f.address.trim() ? { address: f.address } : {}),
  eventDate: f.eventDate, registrationDeadline: fromLocal(f.deadline), capacity: parseFaNumber(f.capacity), fee: parseFaNumber(f.fee) || 0,
  description: f.description, genders: f.genders,
  ageGroups: f.ageGroups.map((g) => ({ key: g.key, name: g.name, minAge: parseFaNumber(g.minAge), ...(num(g.maxAge) !== undefined ? { maxAge: num(g.maxAge) } : {}) })),
  weightClasses: f.weightClasses.map((w) => ({
    key: w.key, name: w.name, gender: w.gender, ageGroup: w.ageGroup,
    ...(num(w.minWeight) !== undefined ? { minWeight: num(w.minWeight) } : {}), ...(num(w.maxWeight) !== undefined ? { maxWeight: num(w.maxWeight) } : {}),
  })),
  rules: { weightModel: f.weightModel, weighInRequired: f.weighInRequired, autoPublishResults: f.autoPublishResults, splitBySkill: f.splitBySkill },
});

type FormInput = ReturnType<typeof toInput>;
const mini = 'h-11';
/** /<club|coach|admin>/competitions/new and /:id/edit — create or edit a competition (draft or rejected: everything; open: limited, the API decides). */
export default function CompetitionFormPage() {
  const { id } = useParams();
  const base = useManageBase();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const existing = useQuery({ queryKey: compKeys.manageOne(id ?? ''), queryFn: () => fetchManagedOne(id!), enabled: !!id });
  const [f, setF] = useState<FormState>(empty);
  const [errors, setErrors] = useState<string[]>([]);
  const [serverError, setServerError] = useState<string>();
  useEffect(() => {
    if (existing.data) setF(fromDto(existing.data));
  }, [existing.data]);
  const limited = !!existing.data && !["draft", "rejected"].includes(existing.data.status);
  const sports = useDisciplines();
  const provinces = useProvinces();
  const cities = useCities(f.provinceId || undefined);
  const set = <K extends keyof FormState>(k: K, v: FormState[K]) => setF((s) => ({ ...s, [k]: v }));

  const save = useMutation({
    mutationFn: (input: FormInput) => (id ? patchCompetition(id, limited ? { description: input.description, venue: input.venue, ...(input.address ? { address: input.address } : {}), capacity: input.capacity, rules: { autoPublishResults: f.autoPublishResults } } : input as never) : createCompetition(input as never)),
    onSuccess: (c) => {
      qc.invalidateQueries({ queryKey: compKeys.all });
      toast.success(id ? 'تغییرات ذخیره شد.' : 'مسابقه به‌صورت پیش‌نویس ساخته شد.');
      navigate(`${base}/competitions/${c.id}`);
    },
    onError: (e) => setServerError((e as Error).message),
  });
  

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    setServerError(undefined);
    const input = toInput(f);
    const r = CompetitionInput.safeParse(input);
    if (!r.success) {
      setErrors([...new Set(r.error.issues.map((i) => i.message))]);
      return;
    }
    setErrors([]);
    save.mutate(r.data as unknown as FormInput);
  };

  if (id && existing.isLoading) return <Skeleton className="h-72 rounded-card" />;
  const row = 'grid gap-2 rounded-control border border-line p-3 sm:grid-cols-6';
  return (
    <form onSubmit={onSubmit} className="max-w-3xl space-y-5" noValidate>
      <h1 className="text-[26px] font-extrabold text-ink">{id ? 'ویرایش مسابقه' : 'مسابقهٔ جدید'}</h1>
      {existing.data?.rejectionReason && <FormAlert>دلیل رد: {existing.data.rejectionReason}</FormAlert>}

      <section className="grid gap-4 rounded-card border border-line bg-white p-4 sm:grid-cols-2" aria-label="اطلاعات کلی">
        <Field label="عنوان مسابقه" required className="sm:col-span-2">{(p) => <Input {...p} className="h-12" value={f.title} maxLength={120} onChange={(e) => set('title', e.target.value)} />}</Field>
        <Field label="رشته" required>
          {(p) => (
            <select {...p} className={selectClass} value={f.sportId} onChange={(e) => set('sportId', e.target.value)}>
              <option value="">انتخاب کنید</option>
              {(sports.data ?? []).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
          )}
        </Field>
        <Field label="نام سالن" required>{(p) => <Input {...p} className="h-12" value={f.venue} onChange={(e) => set('venue', e.target.value)} />}</Field>
        <Field label="استان" required>
          {(p) => (
            <select {...p} className={selectClass} value={f.provinceId} onChange={(e) => setF((s) => ({ ...s, provinceId: e.target.value, cityId: '' }))}>
              <option value="">انتخاب کنید</option>
              {(provinces.data ?? []).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
          )}
        </Field>
        <Field label="شهر" required>
          {(p) => (
            <select {...p} className={selectClass} value={f.cityId} disabled={!f.provinceId} onChange={(e) => set('cityId', e.target.value)}>
              <option value="">انتخاب کنید</option>
              {(cities.data ?? []).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
          )}
        </Field>
        <Field label="آدرس" optional className="sm:col-span-2">{(p) => <Input {...p} className="h-12" value={f.address} onChange={(e) => set('address', e.target.value)} />}</Field>
        <Field label="روز مسابقه (میلادی YYYY-MM-DD)" required>{(p) => <Input {...p} dir="ltr" inputMode="numeric" placeholder="2027-01-20" className="h-12 text-start" value={f.eventDate} onChange={(e) => set('eventDate', e.target.value.trim())} />}</Field>
        <Field label="مهلت ثبت‌نام (به وقت تهران)" required>{(p) => <Input {...p} type="datetime-local" dir="ltr" className="h-12 text-start" value={f.deadline} onChange={(e) => set('deadline', e.target.value)} />}</Field>
        <Field label="ظرفیت (نفر)" required>{(p) => <Input {...p} inputMode="numeric" className="h-12" value={f.capacity} onChange={(e) => set('capacity', e.target.value)} />}</Field>
        <Field label="هزینهٔ ثبت‌نام (تومان؛ صفر = رایگان)" required>{(p) => <Input {...p} inputMode="numeric" className="h-12" value={f.fee} onChange={(e) => set('fee', e.target.value)} />}</Field>
        <Field label="توضیحات" optional className="sm:col-span-2">{(p) => <Textarea {...p} rows={4} maxLength={4000} value={f.description} onChange={(e) => set('description', e.target.value)} />}</Field>
      </section>

      <section className="space-y-3 rounded-card border border-line bg-white p-4" aria-label="قوانین">
        <h2 className="text-[17px] font-extrabold text-ink">قوانین و دسته‌بندی خودکار</h2>
        <fieldset className="flex flex-wrap gap-4 text-sm">
          <legend className="mb-1 font-bold text-ink">جنسیت‌های مجاز</legend>
          {(['male', 'female'] as const).map((g) => (
            <label key={g} className="flex items-center gap-2">
              <input type="checkbox" checked={f.genders.includes(g)} onChange={(e) => set('genders', e.target.checked ? [...f.genders, g] : f.genders.filter((x) => x !== g))} />
              {GenderLabels[g]}
            </label>
          ))}
        </fieldset>
        <Field label="مدل وزنی">
          {(p) => (
            <select {...p} className={selectClass} value={f.weightModel} onChange={(e) => set('weightModel', e.target.value)}>
              {WeightModels.map((m) => <option key={m} value={m}>{WeightModelLabels[m]}</option>)}
            </select>
          )}
        </Field>
        <div className="flex flex-wrap gap-x-6 gap-y-2 text-sm">
          <label className="flex items-center gap-2"><input type="checkbox" checked={f.weighInRequired} onChange={(e) => set('weighInRequired', e.target.checked)} />وزن‌کشی پیش از تولید جدول الزامی است</label>
          <label className="flex items-center gap-2"><input type="checkbox" checked={f.splitBySkill} onChange={(e) => set('splitBySkill', e.target.checked)} />تفکیک بر اساس سطح مهارت</label>
          <label className="flex items-center gap-2"><input type="checkbox" checked={f.autoPublishResults} onChange={(e) => set('autoPublishResults', e.target.checked)} />انتشار خودکار نتایج</label>
        </div>
      </section>

      <section className="space-y-3 rounded-card border border-line bg-white p-4" aria-label="گروه‌های سنی">
        <div className="flex items-center justify-between">
          <h2 className="text-[17px] font-extrabold text-ink">گروه‌های سنی</h2>
          <Button type="button" variant="outline" size="sm" onClick={() => set('ageGroups', [...f.ageGroups, { key: `g${f.ageGroups.length + 1}`, name: '', minAge: '', maxAge: '' }])}><Plus data-icon="inline-start" aria-hidden="true" />افزودن</Button>
        </div>
        {f.ageGroups.map((g, i) => (
          <div key={i} className={row}>
            <Input aria-label={`کلید گروه سنی ${i + 1}`} dir="ltr" className={mini} placeholder="key" value={g.key} onChange={(e) => set('ageGroups', f.ageGroups.map((x, j) => (j === i ? { ...x, key: e.target.value } : x)))} />
            <Input aria-label={`نام گروه سنی ${i + 1}`} className={`${mini} sm:col-span-2`} placeholder="نام" value={g.name} onChange={(e) => set('ageGroups', f.ageGroups.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)))} />
            <Input aria-label={`حداقل سن ${i + 1}`} inputMode="numeric" className={mini} placeholder="از سن" value={g.minAge} onChange={(e) => set('ageGroups', f.ageGroups.map((x, j) => (j === i ? { ...x, minAge: e.target.value } : x)))} />
            <Input aria-label={`حداکثر سن ${i + 1}`} inputMode="numeric" className={mini} placeholder="تا سن (خالی = بدون سقف)" value={g.maxAge} onChange={(e) => set('ageGroups', f.ageGroups.map((x, j) => (j === i ? { ...x, maxAge: e.target.value } : x)))} />
            <Button type="button" variant="ghost" size="icon" aria-label={`حذف گروه سنی ${i + 1}`} onClick={() => set('ageGroups', f.ageGroups.filter((_, j) => j !== i))}><X aria-hidden="true" /></Button>
          </div>
        ))}
      </section>

      <section className="space-y-3 rounded-card border border-line bg-white p-4" aria-label="دسته‌های وزنی">
        <div className="flex items-center justify-between">
          <h2 className="text-[17px] font-extrabold text-ink">دسته‌های وزنی</h2>
          <Button type="button" variant="outline" size="sm" onClick={() => set('weightClasses', [...f.weightClasses, { key: `w${f.weightClasses.length + 1}`, name: '', gender: 'any', ageGroup: f.ageGroups[0]?.key ?? '', minWeight: '', maxWeight: '' }])}><Plus data-icon="inline-start" aria-hidden="true" />افزودن</Button>
        </div>
        {f.weightClasses.length === 0 && <p className="text-[13px] text-ink-2">بدون دستهٔ وزنی، فقط بر اساس سن و جنسیت دسته‌بندی می‌شود.</p>}
        {f.weightClasses.map((w, i) => {
          const upd = (patch: Partial<WeightRow>) => set('weightClasses', f.weightClasses.map((x, j) => (j === i ? { ...x, ...patch } : x)));
          return (
            <div key={i} className={row}>
              <Input aria-label={`کلید دسته وزنی ${i + 1}`} dir="ltr" className={mini} placeholder="key" value={w.key} onChange={(e) => upd({ key: e.target.value })} />
              <Input aria-label={`نام دسته وزنی ${i + 1}`} className={mini} placeholder="نام" value={w.name} onChange={(e) => upd({ name: e.target.value })} />
              <select aria-label={`جنسیت دسته ${i + 1}`} className={`${selectClass} h-11`} value={w.gender} onChange={(e) => upd({ gender: e.target.value })}>
                <option value="any">همه</option><option value="male">آقایان</option><option value="female">بانوان</option>
              </select>
              <select aria-label={`گروه سنی دسته ${i + 1}`} className={`${selectClass} h-11`} value={w.ageGroup} onChange={(e) => upd({ ageGroup: e.target.value })}>
                {f.ageGroups.map((g) => <option key={g.key} value={g.key}>{g.name || g.key}</option>)}
              </select>
              <div className="grid grid-cols-2 gap-2">
                <Input aria-label={`حداقل وزن ${i + 1}`} inputMode="decimal" className={mini} placeholder="از کیلو" value={w.minWeight} onChange={(e) => upd({ minWeight: e.target.value })} />
                <Input aria-label={`حداکثر وزن ${i + 1}`} inputMode="decimal" className={mini} placeholder="تا کیلو" value={w.maxWeight} onChange={(e) => upd({ maxWeight: e.target.value })} />
              </div>
              <Button type="button" variant="ghost" size="icon" aria-label={`حذف دسته وزنی ${i + 1}`} onClick={() => set('weightClasses', f.weightClasses.filter((_, j) => j !== i))}><X aria-hidden="true" /></Button>
            </div>
          );
        })}
      </section>

      {errors.length > 0 && (
        <FormAlert>
          <ul className="list-disc ps-4">{errors.map((m) => <li key={m}>{m}</li>)}</ul>
        </FormAlert>
      )}
      {serverError && <FormAlert>{serverError}</FormAlert>}
      <div className="flex gap-2">
        <Button type="submit" size="lg" disabled={save.isPending}>{save.isPending && <Loader2 className="animate-spin" data-icon="inline-start" aria-hidden="true" />}{id ? 'ذخیره' : 'ساخت پیش‌نویس'}</Button>
        <Button asChild type="button" variant="outline" size="lg"><Link to={id ? `${base}/competitions/${id}` : `${base}/competitions`}>انصراف</Link></Button>
      </div>
    </form>
  );
}
