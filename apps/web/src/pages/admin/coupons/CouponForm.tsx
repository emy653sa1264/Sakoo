import { CouponBulkInput, CouponInput, CouponPatch } from '@seko/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Copy, Wand2 } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { toast } from 'sonner';
import { REQUIRED_LABEL } from '@/components/common/RequiredMark';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { bulkCreateCoupons, couponKeys, createCoupon, generateCouponCode, updateCoupon, type BulkResult, type CouponDto } from '@/features/coupons/api';
import { faNum, parseFaNumber } from '@/lib/format';
import { useDisciplines } from '@/lib/queries';
import { cn } from '@/lib/utils';

const pad = (n: number) => String(n).padStart(2, '0');
/** ISO instant → value for `<input type="datetime-local">` in the viewer's zone. */
const toLocal = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
const toIso = (v: string) => (v && !Number.isNaN(new Date(v).getTime()) ? new Date(v).toISOString() : '');
const optNum = (s: string) => (s.trim() === '' ? null : parseFaNumber(s));
const FIELD = 'h-11 rounded-control border border-line bg-white px-3 text-sm';
const LABEL = 'mb-1 block text-sm font-bold text-ink';

function Field({ id, label, required, children, hint }: { id: string; label: string; required?: boolean; children: ReactNode; hint?: string }) {
  return (
    <div>
      <label htmlFor={id} className={cn(LABEL, required && REQUIRED_LABEL)}>{label}</label>
      {children}
      {hint && <p className="mt-1 text-xs text-ink-2">{hint}</p>}
    </div>
  );
}

export async function copyText(text: string, ok = 'کپی شد.') {
  try {
    await navigator.clipboard.writeText(text);
    toast.success(ok);
  } catch {
    toast.error('کپی انجام نشد.');
  }
}

/** Create / edit / bulk-create form (design 04 «کوپن جدید»). In bulk mode the code is replaced by count + prefix. */
export function CouponForm({ mode, coupon, onDone }: { mode: 'create' | 'edit' | 'bulk'; coupon?: CouponDto; onDone: () => void }) {
  const qc = useQueryClient();
  const disciplines = useDisciplines();
  const now = new Date();
  const [name, setName] = useState(coupon?.campaignName ?? '');
  const [code, setCode] = useState(coupon?.code ?? '');
  const [count, setCount] = useState('');
  const [prefix, setPrefix] = useState('');
  const [type, setType] = useState<'percentage' | 'fixed_amount'>(coupon?.discountType ?? 'percentage');
  const [value, setValue] = useState(coupon ? String(coupon.discountValue) : '');
  const [min, setMin] = useState(coupon?.minimumBookingAmount ? String(coupon.minimumBookingAmount) : '');
  const [cap, setCap] = useState(coupon?.maximumDiscountAmount ? String(coupon.maximumDiscountAmount) : '');
  const [start, setStart] = useState(toLocal(coupon ? new Date(coupon.startAt) : now));
  const [end, setEnd] = useState(toLocal(coupon ? new Date(coupon.expiresAt) : new Date(now.getTime() + 30 * 86_400_000)));
  const [total, setTotal] = useState(coupon?.totalUsageLimit ? String(coupon.totalUsageLimit) : '');
  const [per, setPer] = useState(String(coupon?.perCustomerLimit ?? 1));
  const [sports, setSports] = useState<string[]>(coupon?.applicableSportIds ?? []);
  const [customers, setCustomers] = useState(coupon?.eligibleCustomerIds.join('\n') ?? '');
  const [stacking, setStacking] = useState(coupon?.allowStacking ?? false);
  const [error, setError] = useState<string>();
  const [result, setResult] = useState<BulkResult>();

  const done = (msg: string) => {
    toast.success(msg);
    void qc.invalidateQueries({ queryKey: couponKeys.all });
  };
  const fail = (e: unknown) => setError((e as Error).message);
  const save = useMutation({
    mutationFn: (body: Record<string, unknown>) => (mode === 'edit' ? updateCoupon(coupon!.id, body) : createCoupon(body)),
    onSuccess: () => { done(mode === 'edit' ? 'کوپن ذخیره شد.' : 'کوپن ساخته شد.'); onDone(); },
    onError: fail,
  });
  const bulk = useMutation({ mutationFn: bulkCreateCoupons, onSuccess: (r) => { setResult(r); done(`${faNum(r.count)} کد ساخته شد.`); }, onError: fail });
  const gen = useMutation({ mutationFn: generateCouponCode, onSuccess: (r) => setCode(r.code), onError: fail });

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    setError(undefined);
    const common = {
      campaignName: name,
      discountType: type,
      discountValue: parseFaNumber(value),
      minimumBookingAmount: optNum(min),
      maximumDiscountAmount: optNum(cap),
      startAt: toIso(start),
      expiresAt: toIso(end),
      totalUsageLimit: optNum(total),
      perCustomerLimit: optNum(per) ?? 1,
      applicableServices: ['space_booking'],
      applicableSportIds: sports,
      applicableSpaceIds: coupon?.applicableSpaceIds ?? [],
      allowStacking: stacking,
    };
    const eligible = customers.split(/[\s,،]+/).filter(Boolean);
    const body: Record<string, unknown> =
      mode === 'bulk' ? { ...common, count: parseFaNumber(count), ...(prefix.trim() ? { prefix } : {}) } : { ...common, eligibleCustomerIds: eligible, ...(mode === 'create' ? { code } : {}) };
    const schema = mode === 'bulk' ? CouponBulkInput : mode === 'edit' ? CouponPatch : CouponInput;
    const parsed = schema.safeParse(body);
    if (!parsed.success) return setError(parsed.error.issues[0]!.message);
    if (mode === 'bulk') bulk.mutate(body);
    else save.mutate(body);
  };

  if (result) {
    return (
      <div className="space-y-3">
        <p className="text-sm font-bold text-ink">{faNum(result.count)} کد ساخته شد.</p>
        <ul dir="ltr" className="max-h-64 overflow-y-auto rounded-control border border-line bg-surface p-3 font-mono text-sm" aria-label="کدهای ساخته‌شده">
          {result.codes.map((c) => <li key={c}>{c}</li>)}
        </ul>
        <div className="flex gap-2">
          <Button type="button" onClick={() => copyText(result.codes.join('\n'), 'همهٔ کدها کپی شد.')}>
            <Copy data-icon="inline-start" aria-hidden="true" />
            کپی همه
          </Button>
          <Button type="button" variant="outline" onClick={onDone}>بستن</Button>
        </div>
      </div>
    );
  }

  return (
    <form onSubmit={submit} noValidate className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2">
        <Field id="cp-name" label="نام کمپین" required>
          <Input id="cp-name" aria-required className={FIELD} value={name} maxLength={80} onChange={(e) => setName(e.target.value)} />
        </Field>
        {mode === 'bulk' ? (
          <>
            <Field id="cp-count" label="تعداد کدها (حداکثر ۵۰۰)" required>
              <Input id="cp-count" aria-required inputMode="numeric" className={FIELD} value={count} onChange={(e) => setCount(e.target.value)} />
            </Field>
            <Field id="cp-prefix" label="پیشوند کد (اختیاری، حداکثر ۸ نویسه)">
              <Input id="cp-prefix" dir="ltr" className={FIELD} value={prefix} onChange={(e) => setPrefix(e.target.value)} />
            </Field>
          </>
        ) : (
          <Field id="cp-code" label="کد" required>
            <div className="flex gap-2">
              <Input id="cp-code" aria-required dir="ltr" className={cn(FIELD, 'font-mono uppercase')} value={code} readOnly={mode === 'edit'} onChange={(e) => setCode(e.target.value)} />
              {mode === 'create' && (
                <Button type="button" variant="outline" className="h-11" disabled={gen.isPending} onClick={() => gen.mutate()}>
                  <Wand2 data-icon="inline-start" aria-hidden="true" />
                  ساخت خودکار
                </Button>
              )}
            </div>
          </Field>
        )}
        <Field id="cp-type" label="نوع تخفیف">
          <select id="cp-type" className={cn(FIELD, 'w-full')} value={type} onChange={(e) => setType(e.target.value as typeof type)}>
            <option value="percentage">درصدی</option>
            <option value="fixed_amount">مبلغ ثابت (تومان)</option>
          </select>
        </Field>
        <Field id="cp-value" label={type === 'percentage' ? 'مقدار (درصد)' : 'مقدار (تومان)'} required>
          <Input id="cp-value" aria-required inputMode="numeric" className={FIELD} value={value} onChange={(e) => setValue(e.target.value)} />
        </Field>
        <Field id="cp-min" label="حداقل مبلغ رزرو (تومان)">
          <Input id="cp-min" inputMode="numeric" className={FIELD} value={min} onChange={(e) => setMin(e.target.value)} />
        </Field>
        <Field id="cp-cap" label="سقف تخفیف (تومان)">
          <Input id="cp-cap" inputMode="numeric" className={FIELD} value={cap} onChange={(e) => setCap(e.target.value)} />
        </Field>
        <Field id="cp-start" label="شروع" required>
          <Input id="cp-start" aria-required type="datetime-local" className={FIELD} value={start} onChange={(e) => setStart(e.target.value)} />
        </Field>
        <Field id="cp-end" label="انقضا" required>
          <Input id="cp-end" aria-required type="datetime-local" className={FIELD} value={end} onChange={(e) => setEnd(e.target.value)} />
        </Field>
        <Field id="cp-total" label="سقف کل استفاده" hint="خالی = نامحدود">
          <Input id="cp-total" inputMode="numeric" className={FIELD} value={total} onChange={(e) => setTotal(e.target.value)} />
        </Field>
        <Field id="cp-per" label="سقف هر مشتری">
          <Input id="cp-per" inputMode="numeric" className={FIELD} value={per} onChange={(e) => setPer(e.target.value)} />
        </Field>
      </div>

      <fieldset>
        <legend className={LABEL}>قابل استفاده برای</legend>
        <div className="flex flex-wrap gap-2">
          <span className="inline-flex h-10 items-center rounded-pill bg-primary px-4 text-[13px] font-bold text-white">رزرو فضا</span>
          <button type="button" aria-pressed={sports.length === 0} onClick={() => setSports([])} className={cn('h-10 rounded-pill border px-4 text-[13px] font-bold', sports.length === 0 ? 'border-primary bg-primary text-white' : 'border-line bg-white text-ink-2')}>
            همه رشته‌ها
          </button>
          {(disciplines.data ?? []).map((d) => {
            const on = sports.includes(d.id);
            return (
              <button key={d.id} type="button" aria-pressed={on} onClick={() => setSports(on ? sports.filter((s) => s !== d.id) : [...sports, d.id])} className={cn('h-10 rounded-pill border px-4 text-[13px] font-bold', on ? 'border-primary bg-primary text-white' : 'border-line bg-white text-ink-2')}>
                {d.name}
              </button>
            );
          })}
        </div>
      </fieldset>

      {mode !== 'bulk' && (
        <Field id="cp-customers" label="مشتریان خاص (اختیاری)" hint="شمارهٔ موبایل‌ها را با فاصله یا خط جدید جدا کنید؛ خالی = عمومی">
          <Textarea id="cp-customers" dir="ltr" rows={2} value={customers} onChange={(e) => setCustomers(e.target.value)} />
        </Field>
      )}

      <label className="flex items-center justify-between gap-3 text-sm font-bold text-ink">
        اجازهٔ ترکیب با تخفیف باشگاه
        <input type="checkbox" role="switch" checked={stacking} onChange={(e) => setStacking(e.target.checked)} className="size-5 accent-primary" />
      </label>

      {error && <p role="alert" className="text-sm text-danger">{error}</p>}
      <div className="flex gap-2">
        <Button type="submit" disabled={save.isPending || bulk.isPending}>{mode === 'bulk' ? 'ساخت کدها' : mode === 'edit' ? 'ذخیره تغییرات' : 'فعال‌سازی'}</Button>
        <Button type="button" variant="outline" onClick={onDone}>انصراف</Button>
      </div>
    </form>
  );
}
