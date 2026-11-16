import { normalizePersianText, slugSchema } from '@seko/shared';
import { useMutation, useQueryClient, type QueryKey } from '@tanstack/react-query';
import { Loader2 } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { Field } from '@/components/auth/fields';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import type { AdminProductDto, ProductInput } from '@/features/commerce/api';
import { parseToman } from '@/features/commerce/money';
import { MoneyInput } from '@/features/commerce/MoneyInput';
import { faNum } from '@/lib/format';
import { ImagesField, Switch } from '@/pages/admin/commerce/ImagesField';
import { errText } from '@/pages/admin/commerce/parts';

interface Draft {
  title: string;
  slug: string;
  category: string;
  price: number | null;
  stock: string;
  description: string;
  active: boolean;
  imageFileIds: string[];
}
const EMPTY: Draft = { title: '', slug: '', category: '', price: null, stock: '', description: '', active: true, imageFileIds: [] };
const toDraft = (p: AdminProductDto): Draft => ({ ...p, price: p.price, stock: String(p.stock) });

type Errors = Partial<Record<keyof Draft | 'form', string>>;

function toInput(d: Draft): { value?: ProductInput; errors: Errors } {
  const errors: Errors = {};
  const title = normalizePersianText(d.title).trim();
  if (title.length < 2) errors.title = 'عنوان حداقل ۲ حرف است.';
  const slug = slugSchema.safeParse(d.slug.trim());
  if (!slug.success) errors.slug = 'نامک فقط شامل حروف، اعداد و خط تیره است.';
  const category = normalizePersianText(d.category).trim();
  if (!category) errors.category = 'دسته را وارد کنید.';
  if (!d.price) errors.price = 'قیمت را وارد کنید.';
  const stock = parseToman(d.stock);
  if (stock === null) errors.stock = 'موجودی را به عدد وارد کنید.';
  if (Object.keys(errors).length) return { errors };
  return {
    errors,
    value: { title, slug: slug.data!, description: d.description.trim(), price: d.price!, category, imageFileIds: d.imageFileIds, stock: stock!, active: d.active },
  };
}

/** Fields that differ from the saved product (PATCH body). */
function diff(input: ProductInput, p: AdminProductDto): Partial<ProductInput> {
  const out: Partial<ProductInput> = {};
  for (const k of Object.keys(input) as (keyof ProductInput)[]) {
    if (JSON.stringify(input[k]) !== JSON.stringify(p[k])) (out as Record<string, unknown>)[k] = input[k];
  }
  return out;
}

export interface ProductDialogProps {
  product?: AdminProductDto;
  open: boolean;
  onClose: () => void;
  create: (input: ProductInput) => Promise<unknown>;
  update: (id: string, patch: Partial<ProductInput>) => Promise<unknown>;
  /** Lists to refresh after saving. */
  invalidate: QueryKey[];
}

/** Product form shared by the admin shop and the seller panel (same fields and validation as the API). */
export function ProductDialog({ product, open, onClose, create, update, invalidate }: ProductDialogProps) {
  const qc = useQueryClient();
  const [d, setD] = useState<Draft>(product ? toDraft(product) : EMPTY);
  const [errors, setErrors] = useState<Errors>({});
  const save = useMutation({
    mutationFn: (input: ProductInput) => (product ? update(product.id, diff(input, product)) : create(input)),
    onSuccess: () => {
      for (const queryKey of invalidate) qc.invalidateQueries({ queryKey });
      qc.invalidateQueries({ queryKey: ['shop'] });
      onClose();
    },
    onError: (e) => setErrors({ form: errText(e) }),
  });
  const set = (p: Partial<Draft>) => setD((cur) => ({ ...cur, ...p }));
  const submit = (e: FormEvent) => {
    e.preventDefault();
    const { value, errors } = toInput(d);
    setErrors(errors);
    if (value) save.mutate(value);
  };
  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle className="text-lg font-extrabold text-ink">{product ? 'ویرایش محصول' : 'محصول جدید'}</DialogTitle>
          <DialogDescription className="text-ink-2">قیمت به تومان؛ اعداد فارسی یا انگلیسی پذیرفته می‌شوند.</DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} noValidate className="grid gap-4 sm:grid-cols-2">
          <Field label="عنوان" required error={errors.title} className="sm:col-span-2">
            {(p) => <Input {...p} className="h-11" maxLength={120} value={d.title} onChange={(e) => set({ title: e.target.value })} />}
          </Field>
          <Field label="نامک (آدرس)" required error={errors.slug} hint="مثال: black-belt">
            {(p) => <Input {...p} className="h-11 text-end" dir="ltr" maxLength={120} value={d.slug} onChange={(e) => set({ slug: e.target.value })} />}
          </Field>
          <Field label="دسته" required error={errors.category}>
            {(p) => <Input {...p} className="h-11" maxLength={40} value={d.category} onChange={(e) => set({ category: e.target.value })} />}
          </Field>
          <Field label="قیمت" required error={errors.price}>
            {(p) => <MoneyInput {...p} className="h-11" value={d.price} onChange={(n) => set({ price: n })} />}
          </Field>
          <Field label="موجودی انبار" required error={errors.stock}>
            {(p) => <Input {...p} className="h-11 text-end" dir="ltr" inputMode="numeric" maxLength={9} value={faNum(d.stock)} onChange={(e) => set({ stock: e.target.value })} />}
          </Field>
          <Field label="توضیحات" optional className="sm:col-span-2">
            {(p) => <Textarea {...p} rows={4} maxLength={5000} value={d.description} onChange={(e) => set({ description: e.target.value })} />}
          </Field>
          <div className="space-y-2 sm:col-span-2">
            <span className="block text-sm font-bold text-ink">تصاویر <span className="ms-1 text-xs font-normal text-ink-2">(اختیاری)</span></span>
            <ImagesField value={d.imageFileIds} onChange={(ids) => set({ imageFileIds: ids })} />
          </div>
          <div className="flex items-center gap-3 sm:col-span-2">
            <Switch checked={d.active} onChange={(v) => set({ active: v })} label="نمایش در فروشگاه" />
            <span className="text-sm text-ink">نمایش در فروشگاه</span>
          </div>
          {errors.form && (
            <p role="alert" className="text-[13px] text-danger sm:col-span-2">
              {errors.form}
            </p>
          )}
          <div className="flex justify-end gap-2 sm:col-span-2">
            <Button type="button" variant="outline" onClick={onClose}>
              انصراف
            </Button>
            <Button type="submit" disabled={save.isPending}>
              {save.isPending && <Loader2 className="animate-spin" aria-hidden="true" />}
              ذخیرهٔ محصول
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
