import { normalizePersianText } from '@seko/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, Loader2 } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { Field, FormAlert } from '@/components/auth/fields';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { Textarea } from '@/components/ui/textarea';
import type { StoreDto } from '@/features/commerce/api';
import { card, PageTitle } from '@/features/commerce/ui';
import { fetchSellerStore, sellerKeys, updateSellerStore, type StorePatch } from '@/features/seller/api';
import { cn } from '@/lib/utils';
import { ImagesField } from '@/pages/admin/commerce/ImagesField';
import { errText } from '@/pages/admin/commerce/parts';
import { LocationFields } from '@/pages/register/InfoFields';

interface Form {
  name: string;
  description: string;
  logoFileId?: string;
  provinceId: string;
  cityId: string;
}
const toForm = (s: StoreDto): Form => ({ name: s.name, description: s.description, logoFileId: s.logoFileId, provinceId: s.provinceId, cityId: s.cityId });

function StoreForm({ store }: { store: StoreDto }) {
  const qc = useQueryClient();
  const [f, setF] = useState<Form>(toForm(store));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saved, setSaved] = useState(false);
  const m = useMutation({
    mutationFn: (body: StorePatch) => updateSellerStore(body),
    onSuccess: (s) => {
      qc.setQueryData(sellerKeys.store, s);
      qc.invalidateQueries({ queryKey: ['shop'] });
      setSaved(true);
    },
  });
  const set = (p: Partial<Form>) => {
    setSaved(false);
    setF((cur) => ({ ...cur, ...p }));
  };
  const submit = (e: FormEvent) => {
    e.preventDefault();
    const name = normalizePersianText(f.name).trim();
    const next: Record<string, string> = {};
    if (name.length < 2 || name.length > 60) next.name = 'نام فروشگاه بین ۲ تا ۶۰ حرف است.';
    if (!f.provinceId) next.provinceId = 'یک گزینه را انتخاب کنید.';
    if (!f.cityId) next.cityId = 'یک گزینه را انتخاب کنید.';
    setErrors(next);
    if (Object.keys(next).length) return;
    const body: StorePatch = {};
    if (name !== store.name) body.name = name;
    if (f.description.trim() !== store.description) body.description = f.description.trim();
    if (f.logoFileId && f.logoFileId !== store.logoFileId) body.logoFileId = f.logoFileId;
    if (f.provinceId !== store.provinceId || f.cityId !== store.cityId) {
      body.provinceId = f.provinceId;
      body.cityId = f.cityId;
    }
    m.mutate(body);
  };
  return (
    <form onSubmit={submit} noValidate className={cn(card, 'space-y-5 p-5 sm:p-6')}>
      <Field label="نام فروشگاه" required error={errors.name}>
        {(p) => <Input {...p} className="h-11" maxLength={60} value={f.name} onChange={(e) => set({ name: e.target.value })} />}
      </Field>
      <p className="text-[13px] text-ink-2">
        آدرس فروشگاه ثابت است: <bdi dir="ltr" className="font-semibold text-ink">/shop/store/{store.slug}</bdi>
      </p>
      <Field label="معرفی فروشگاه" optional>
        {(p) => <Textarea {...p} rows={4} maxLength={1000} value={f.description} onChange={(e) => set({ description: e.target.value })} />}
      </Field>
      <div className="space-y-2">
        <span className="block text-sm font-bold text-ink">لوگو</span>
        <ImagesField value={f.logoFileId ? [f.logoFileId] : []} onChange={(ids) => set({ logoFileId: ids[ids.length - 1] })} max={1} label="بارگذاری لوگو" />
      </div>
      <LocationFields
        provinceId={f.provinceId}
        cityId={f.cityId}
        errors={errors}
        onChange={(p) => set({ ...(p.provinceId !== undefined ? { provinceId: p.provinceId } : {}), ...(p.cityId !== undefined ? { cityId: p.cityId } : {}) })}
      />
      {m.error && <FormAlert>{errText(m.error)}</FormAlert>}
      <div className="flex flex-wrap items-center justify-end gap-3">
        {saved && (
          <span role="status" className="me-auto inline-flex items-center gap-1.5 text-sm font-semibold text-success">
            <CheckCircle2 className="size-4" aria-hidden="true" />
            ذخیره شد.
          </span>
        )}
        <Button type="submit" disabled={m.isPending}>
          {m.isPending && <Loader2 className="animate-spin" aria-hidden="true" />}
          ذخیرهٔ تغییرات
        </Button>
      </div>
    </form>
  );
}

/** `/seller/store` — the seller edits their store front (name, description, logo, city); the slug stays. */
export default function SellerStorePage() {
  const q = useQuery({ queryKey: sellerKeys.store, queryFn: fetchSellerStore });
  return (
    <div className="space-y-5">
      <PageTitle title="فروشگاه من" subtitle="آنچه خریداران در صفحهٔ فروشگاه شما می‌بینند." />
      {q.isLoading ? <Skeleton className="h-72 rounded-card" /> : q.data ? <StoreForm store={q.data} /> : <FormAlert>{q.error?.message ?? 'خطا'}</FormAlert>}
    </div>
  );
}
