import { SpaceInput, type SpaceDto } from '@seko/shared';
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
import { ImagesField } from '@/pages/admin/commerce/ImagesField';
import { adminUpdateSpace, createSpace, DAY_NAMES, fetchAdminSpace, fetchMySpace, spaceKeys, updateSpace } from '@/features/spaces/api';
import { faNum, parseFaNumber } from '@/lib/format';
import { useCities, useDisciplines, useProvinces } from '@/lib/queries';
import { useSpacesBase } from './MySpacesPage';

const selectClass =
  'h-12 w-full rounded-control border border-line bg-white px-3.5 text-[15px] text-ink outline-none focus:border-primary focus:ring-3 focus:ring-primary/20 disabled:bg-surface';

interface Win {
  day: number;
  start: string;
  end: string;
}
interface FormState {
  name: string;
  sportId: string;
  description: string;
  address: string;
  provinceId: string;
  cityId: string;
  imageFileIds: string[];
  equipment: string[];
  capacity: string;
  pricingType: 'hourly' | 'session';
  basePrice: string;
  schedule: Win[];
}

const empty: FormState = {
  name: '', sportId: '', description: '', address: '', provinceId: '', cityId: '', imageFileIds: [], equipment: [],
  capacity: '', pricingType: 'hourly', basePrice: '', schedule: [{ day: 0, start: '08:00', end: '10:00' }],
};
const fromDto = (s: SpaceDto): FormState => ({
  name: s.name, sportId: s.sportId, description: s.description ?? '', address: s.address, provinceId: s.provinceId, cityId: s.cityId,
  imageFileIds: s.imageFileIds ?? [], equipment: s.equipment, capacity: String(s.capacity), pricingType: s.pricingType, basePrice: String(s.basePrice),
  schedule: s.schedule.map((w) => ({ ...w })),
});
const toInput = (f: FormState) => ({
  name: f.name,
  sportId: f.sportId,
  ...(f.description.trim() ? { description: f.description } : {}),
  address: f.address,
  provinceId: f.provinceId,
  cityId: f.cityId,
  imageFileIds: f.imageFileIds,
  equipment: f.equipment,
  capacity: parseFaNumber(f.capacity),
  pricingType: f.pricingType,
  basePrice: parseFaNumber(f.basePrice),
  schedule: f.schedule,
});

/** Create or edit a space — design 03 «فضای جدید» form; shared by club manager, coach and (admin mode) the moderation queue. */
export default function SpaceFormPage({ admin = false }: { admin?: boolean }) {
  const { id } = useParams();
  const editing = !!id && id !== 'new';
  const base = useSpacesBase();
  const back = admin ? '/admin/spaces' : base;
  const nav = useNavigate();
  const qc = useQueryClient();
  const [f, setF] = useState<FormState>(empty);
  const [original, setOriginal] = useState<SpaceDto>();
  const [error, setError] = useState<string>();
  const [equip, setEquip] = useState('');
  const existing = useQuery({ queryKey: admin ? ['spaces', 'admin-one', id] : spaceKeys.mineOne(id ?? ''), queryFn: () => (admin ? fetchAdminSpace(id!) : fetchMySpace(id!)), enabled: editing });
  useEffect(() => {
    if (existing.data) {
      setF(fromDto(existing.data));
      setOriginal(existing.data);
    }
  }, [existing.data]);
  const sports = useDisciplines();
  const provinces = useProvinces();
  const cities = useCities(f.provinceId || undefined);
  const set = <K extends keyof FormState>(k: K, v: FormState[K]) => setF((p) => ({ ...p, [k]: v }));

  const parsed = SpaceInput.safeParse(toInput(f));
  const fieldError = (k: string) => (parsed.success ? undefined : parsed.error.issues.find((i) => i.path[0] === k)?.message);
  const [touched, setTouched] = useState(false);
  const show = (k: string) => (touched ? fieldError(k) : undefined);

  const save = useMutation({
    mutationFn: async () => {
      const input = parsed.data!;
      if (!editing) return createSpace(input);
      // Unchanged images are left out: an admin's patch cannot re-validate the owner's files.
      const patch = { ...input, ...(JSON.stringify(input.imageFileIds) === JSON.stringify(original?.imageFileIds) ? { imageFileIds: undefined } : {}) };
      return admin ? adminUpdateSpace(id!, patch) : updateSpace(id!, patch);
    },
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: ['spaces'] });
      toast.success(editing ? 'تغییرات ذخیره شد.' : 'فضا برای تأیید ارسال شد.');
      nav(back);
    },
    onError: (e) => setError((e as Error).message),
  });
  const submit = (e: FormEvent) => {
    e.preventDefault();
    setTouched(true);
    setError(undefined);
    if (parsed.success) save.mutate();
  };
  const addEquip = () => {
    const v = equip.trim();
    if (v && !f.equipment.includes(v) && f.equipment.length < 30) set('equipment', [...f.equipment, v]);
    setEquip('');
  };
  const setWin = (i: number, patch: Partial<Win>) => set('schedule', f.schedule.map((w, j) => (j === i ? { ...w, ...patch } : w)));

  if (editing && existing.isLoading) return <Skeleton className="h-96 rounded-card" />;
  if (editing && existing.isError) return <FormAlert>{(existing.error as Error).message}</FormAlert>;

  return (
    <form onSubmit={submit} noValidate className="max-w-3xl space-y-5 rounded-card border border-line bg-white p-5 sm:p-6">
      <h1 className="text-[22px] font-extrabold text-ink">{editing ? 'ویرایش فضا' : 'فضای جدید'}</h1>
      {editing && original?.status === 'published' && !admin && (
        <p className="rounded-control bg-warning-50 p-3 text-[13px] text-warning">با تغییر نام، توضیحات، تصاویر، نشانی، رشته یا امکانات، فضا دوباره برای تأیید مدیر ارسال می‌شود.</p>
      )}
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="نام فضا" required error={show('name')}>
          {(p) => <Input {...p} value={f.name} maxLength={80} placeholder="سالن تاتامی C" onChange={(e) => set('name', e.target.value)} />}
        </Field>
        <Field label="رشته" required error={show('sportId')}>
          {(p) => (
            <select {...p} className={selectClass} value={f.sportId} onChange={(e) => set('sportId', e.target.value)}>
              <option value="">انتخاب رشته</option>
              {(sports.data ?? []).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
          )}
        </Field>
        <Field label="ظرفیت" required error={show('capacity')}>
          {(p) => <Input {...p} inputMode="numeric" value={f.capacity} onChange={(e) => set('capacity', e.target.value)} />}
        </Field>
        <Field label="نوع قیمت" required>
          {(p) => (
            <select {...p} className={selectClass} value={f.pricingType} onChange={(e) => set('pricingType', e.target.value as FormState['pricingType'])}>
              <option value="hourly">ساعتی</option>
              <option value="session">جلسه‌ای</option>
            </select>
          )}
        </Field>
        <Field label="قیمت پایه (تومان)" required error={show('basePrice')} hint="حداقل ۱٬۰۰۰ تومان">
          {(p) => <Input {...p} inputMode="numeric" value={f.basePrice} onChange={(e) => set('basePrice', e.target.value)} />}
        </Field>
        <Field label="استان" required error={show('provinceId')}>
          {(p) => (
            <select {...p} className={selectClass} value={f.provinceId} onChange={(e) => setF((s) => ({ ...s, provinceId: e.target.value, cityId: '' }))}>
              <option value="">انتخاب استان</option>
              {(provinces.data ?? []).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
          )}
        </Field>
        <Field label="شهر" required error={show('cityId')}>
          {(p) => (
            <select {...p} className={selectClass} value={f.cityId} disabled={!f.provinceId} onChange={(e) => set('cityId', e.target.value)}>
              <option value="">انتخاب شهر</option>
              {(cities.data ?? []).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
          )}
        </Field>
      </div>
      <Field label="آدرس" required error={show('address')}>
        {(p) => <Input {...p} value={f.address} maxLength={200} placeholder="شیراز، معالی‌آباد…" onChange={(e) => set('address', e.target.value)} />}
      </Field>
      <Field label="توضیحات" optional error={show('description')}>
        {(p) => <Textarea {...p} rows={3} maxLength={2000} value={f.description} onChange={(e) => set('description', e.target.value)} />}
      </Field>

      <div className="space-y-2">
        <p className="text-sm font-bold text-ink after:ms-0.5 after:font-bold after:text-danger after:content-['*']">تصاویر (چندتایی)</p>
        <ImagesField value={f.imageFileIds} onChange={(ids) => set('imageFileIds', ids)} max={10} label="افزودن تصویر فضا" />
        {show('imageFileIds') && <p className="text-[13px] text-danger">{show('imageFileIds')}</p>}
      </div>

      <div className="space-y-2">
        <p className="text-sm font-bold text-ink">امکانات</p>
        <ul className="flex flex-wrap gap-2">
          {f.equipment.map((e) => (
            <li key={e} className="inline-flex items-center gap-1 rounded-pill bg-primary px-3 py-1.5 text-[13px] font-bold text-white">
              {e}
              <button type="button" aria-label={`حذف ${e}`} onClick={() => set('equipment', f.equipment.filter((x) => x !== e))}><X className="size-3.5" aria-hidden="true" /></button>
            </li>
          ))}
        </ul>
        <div className="flex gap-2">
          <Input aria-label="امکانات جدید" value={equip} maxLength={40} placeholder="مثلاً رختکن" onChange={(e) => setEquip(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && (e.preventDefault(), addEquip())} />
          <Button type="button" variant="outline" onClick={addEquip}>افزودن</Button>
        </div>
      </div>

      <fieldset className="space-y-2">
        <legend className="text-sm font-bold text-ink after:ms-0.5 after:font-bold after:text-danger after:content-['*']">برنامهٔ هفتگی (روزها و ساعت‌های فعال)</legend>
        {f.schedule.map((w, i) => (
          <div key={i} className="flex flex-wrap items-center gap-2" role="group" aria-label={`بازه ${faNum(i + 1)}`}>
            <select aria-label="روز" className={selectClass + ' !w-36'} value={w.day} onChange={(e) => setWin(i, { day: Number(e.target.value) })}>
              {DAY_NAMES.map((d, di) => <option key={d} value={di}>{d}</option>)}
            </select>
            <input type="time" aria-label="شروع" className={selectClass + ' !w-32'} value={w.start} onChange={(e) => setWin(i, { start: e.target.value })} />
            <span aria-hidden="true">تا</span>
            <input type="time" aria-label="پایان" className={selectClass + ' !w-32'} value={w.end} onChange={(e) => setWin(i, { end: e.target.value })} />
            <Button type="button" variant="outline" size="sm" aria-label={`حذف بازه ${faNum(i + 1)}`} onClick={() => set('schedule', f.schedule.filter((_, j) => j !== i))}>
              <X aria-hidden="true" />
            </Button>
          </div>
        ))}
        <Button type="button" variant="outline" size="sm" onClick={() => set('schedule', [...f.schedule, { day: 0, start: '08:00', end: '10:00' }])}>
          <Plus data-icon="inline-start" aria-hidden="true" />
          افزودن بازه
        </Button>
        {show('schedule') && <p className="text-[13px] text-danger">{show('schedule')}</p>}
      </fieldset>

      <FormAlert>{error}</FormAlert>
      <div className="flex flex-wrap gap-3">
        <Button type="submit" disabled={!parsed.success || save.isPending} aria-busy={save.isPending}>
          {save.isPending && <Loader2 className="animate-spin" aria-hidden="true" />}
          {editing ? 'ذخیرهٔ تغییرات' : 'ارسال برای تأیید ادمین'}
        </Button>
        <Button asChild variant="outline"><Link to={back}>انصراف</Link></Button>
      </div>
    </form>
  );
}
