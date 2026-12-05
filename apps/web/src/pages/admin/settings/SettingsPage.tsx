import { CoachShareKindLabels, CoachShareKinds, toAsciiDigits, type ApplicantRole, type CoachShareKind, type CoachShareRule } from '@seko/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, Loader2, Settings2, UserPlus, Users, Wallet } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { z } from 'zod';
import { Field, FormAlert } from '@/components/auth/fields';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { ROLE_LABEL, ROLE_ORDER } from '@/features/admin/labels';
import { fetchSettings, platformKeys, saveSettings, type PlatformSettings } from '@/features/admin/platform-api';
import { MoneyInput } from '@/features/commerce/MoneyInput';
import { faDate, faNum, faTime, parseFaNumber } from '@/lib/format';
import { cn } from '@/lib/utils';

const SELLER_FEE_ERROR = 'کارمزد فروشندگان باید عدد صحیح بین ۰ و ۵۰ باشد.';

/** Same limits as the API (`apps/api/src/settings/settings.module.ts`). */
const schema = z.object({
  platformFeePercent: z.number({ error: 'کارمزد را وارد کنید.' }).min(0, 'کارمزد نمی‌تواند منفی باشد.').max(50, 'کارمزد حداکثر ۵۰٪ است.'),
  withdrawalMin: z
    .number({ error: 'حداقل برداشت را وارد کنید.' })
    .int()
    .min(50_000, 'حداقل برداشت نمی‌تواند کمتر از ۵۰٬۰۰۰ تومان باشد.')
    .max(50_000_000, 'حداقل برداشت بیش از حد بزرگ است.'),
  tuitionDueDay: z.number({ error: 'روز سررسید را وارد کنید.' }).int('روز سررسید بین ۱ تا ۲۹ است.').min(1, 'روز سررسید بین ۱ تا ۲۹ است.').max(29, 'روز سررسید بین ۱ تا ۲۹ است.'),
  supportPhone: z.string().regex(/^(\d{8,13})?$/, 'شمارهٔ پشتیبانی معتبر نیست.'),
  sellerCommissionPercent: z
    .number({ error: 'کارمزد فروشندگان را وارد کنید.' })
    .int(SELLER_FEE_ERROR)
    .min(0, SELLER_FEE_ERROR)
    .max(50, SELLER_FEE_ERROR),
});
type FieldKey = keyof z.infer<typeof schema>;

interface Form {
  fee: string;
  withdrawalMin: number | null;
  day: string;
  phone: string;
  sellerFee: string;
  share: Record<CoachShareKind, { enabled: boolean; mode: CoachShareRule['mode']; value: string }>;
  open: Record<ApplicantRole, boolean>;
}

/** The shared `parseFaNumber` (p17), also taking «/» and «،» as the decimal separator; undefined when empty. */
function toNumber(s: string): number | undefined {
  const t = s.trim();
  return t ? parseFaNumber(t.replace(/[/،,]/g, '٫')) : undefined;
}
const digitsOnly = (s: string) => toAsciiDigits(s).replace(/[\s-]/g, '');

const fromSettings = (s: PlatformSettings): Form => ({
  fee: faNum(String(s.platformFeePercent)),
  withdrawalMin: s.withdrawalMin,
  day: faNum(String(s.tuitionDueDay)),
  phone: s.supportPhone ? faNum(s.supportPhone) : '',
  sellerFee: faNum(String(s.sellerCommissionPercent ?? 10)),
  share: Object.fromEntries(CoachShareKinds.map((k) => [k, { ...s.coachShare[k], value: faNum(String(s.coachShare[k].value)) }])) as Form['share'],
  open: { ...s.registrationOpen },
});

function Card({ title, icon: Icon, children }: { title: string; icon: typeof Wallet; children: ReactNode }) {
  return (
    <section aria-label={title} className="rounded-card border border-line/70 bg-white p-5 shadow-card sm:p-6">
      <h2 className="mb-5 flex items-center gap-2 text-base font-extrabold text-ink">
        <Icon className="size-4.5 text-primary" aria-hidden="true" />
        {title}
      </h2>
      <div className="space-y-5">{children}</div>
    </section>
  );
}

function Switch({ label, checked, onChange }: { label: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <div className="flex items-center justify-between gap-3 py-2.5">
      <span className="text-sm font-semibold text-ink" aria-hidden="true">
        {label}
      </span>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-label={label}
        onClick={() => onChange(!checked)}
        className={cn(
          'relative h-7 w-12 shrink-0 rounded-pill transition-colors focus-visible:ring-3 focus-visible:ring-primary/30 focus-visible:outline-none',
          checked ? 'bg-primary' : 'bg-line',
        )}
      >
        <span className={cn('absolute top-1 size-5 rounded-full bg-white shadow transition-all', checked ? 'start-6' : 'start-1')} />
      </button>
    </div>
  );
}

/** /admin/settings — platform settings (spec: super admin manages platform settings). */
export default function SettingsPage() {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: platformKeys.settings(), queryFn: fetchSettings });
  const [edited, setForm] = useState<Form | null>(null);
  // Untouched form = the saved settings (derived, no effect).
  const form = edited ?? (q.data ? fromSettings(q.data) : null);
  const [errors, setErrors] = useState<Partial<Record<FieldKey, string>>>({});
  const [saved, setSaved] = useState(false);
  const [shareErrors, setShareErrors] = useState<Partial<Record<CoachShareKind, string>>>({});

  const m = useMutation({
    mutationFn: saveSettings,
    onSuccess: (s) => {
      qc.setQueryData(platformKeys.settings(), s);
      setForm(fromSettings(s));
      setSaved(true);
    },
  });

  const patch = (p: Partial<Form>) => {
    setSaved(false);
    if (form) setForm({ ...form, ...p });
  };

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!form) return;
    const input = {
      platformFeePercent: toNumber(form.fee),
      withdrawalMin: form.withdrawalMin ?? undefined,
      tuitionDueDay: toNumber(form.day),
      supportPhone: digitsOnly(form.phone),
      sellerCommissionPercent: toNumber(form.sellerFee),
    };
    const r = schema.safeParse(input);
    if (!r.success) {
      const next: Partial<Record<FieldKey, string>> = {};
      for (const issue of r.error.issues) {
        const k = issue.path[0] as FieldKey;
        next[k] ??= Number.isNaN((input as Record<string, unknown>)[k]) ? 'عدد معتبر وارد کنید.' : issue.message;
      }
      setErrors(next);
      return;
    }
    const coachShare: Partial<Record<CoachShareKind, CoachShareRule>> = {};
    const shareErrors: Partial<Record<CoachShareKind, string>> = {};
    for (const k of CoachShareKinds) {
      const row = form.share[k];
      const value = toNumber(row.value);
      if (value === undefined || !Number.isInteger(value) || value < 1) shareErrors[k] = 'مقدار سهم باید عدد صحیح و بیشتر از صفر باشد.';
      else if (row.mode === 'percent' && value > 100) shareErrors[k] = 'سهم درصدی حداکثر ۱۰۰٪ است.';
      else coachShare[k] = { enabled: row.enabled, mode: row.mode, value };
    }
    setShareErrors(shareErrors);
    setErrors({});
    if (Object.keys(shareErrors).length) return;
    m.mutate({ ...r.data, coachShare, registrationOpen: form.open });
  };

  return (
    <div className="space-y-5">
      <header>
        <h1 className="text-[26px] leading-tight font-extrabold text-ink sm:text-h1">تنظیمات</h1>
        <p className="mt-1 text-sm text-ink-2">
          {q.data?.updatedAt ? `آخرین تغییر: ${faDate(q.data.updatedAt)} · ${faTime(q.data.updatedAt)}` : 'تنظیمات عمومی پلتفرم سکو'}
        </p>
      </header>

      {q.isError ? (
        <FormAlert>{q.error.message}</FormAlert>
      ) : !form ? (
        <div className="grid gap-5 lg:grid-cols-2" aria-busy="true">
          <Skeleton className="h-80 rounded-card" />
          <Skeleton className="h-80 rounded-card" />
        </div>
      ) : (
        <form onSubmit={submit} noValidate className="space-y-5">
          <div className="grid gap-5 lg:grid-cols-2">
            <Card title="مالی" icon={Wallet}>
              <Field label="کارمزد پلتفرم (درصد)" required hint="فعلاً فقط ذخیره می‌شود و از پرداخت‌ها کسر نمی‌شود." error={errors.platformFeePercent}>
                {(p) => (
                  <Input {...p} inputMode="decimal" dir="ltr" className="h-12 text-end" value={form.fee} onChange={(e) => patch({ fee: e.target.value })} />
                )}
              </Field>
              <Field label="حداقل مبلغ برداشت" required hint="درخواست‌های برداشت کمتر از این مبلغ پذیرفته نمی‌شوند." error={errors.withdrawalMin}>
                {(p) => <MoneyInput {...p} value={form.withdrawalMin} onChange={(v) => patch({ withdrawalMin: v })} />}
              </Field>
              <Field
                label="کارمزد فروش فروشندگان (درصد)"
                required
                hint="از هر فروش فروشندگان هنگام تسویه کسر می‌شود؛ باقی‌مانده (گرد به پایین) به کیف پول فروشنده می‌رود."
                error={errors.sellerCommissionPercent}
              >
                {(p) => (
                  <Input {...p} inputMode="numeric" dir="ltr" className="h-12 text-end" value={form.sellerFee} onChange={(e) => patch({ sellerFee: e.target.value })} />
                )}
              </Field>
              <Field label="روز سررسید شهریه" required hint="روز ماه شمسی (۱ تا ۲۹)؛ شهریهٔ پرداخت‌نشده پس از این روز معوق می‌شود." error={errors.tuitionDueDay}>
                {(p) => (
                  <Input {...p} inputMode="numeric" dir="ltr" className="h-12 text-end" value={form.day} onChange={(e) => patch({ day: e.target.value })} />
                )}
              </Field>
            </Card>

            <Card title="سهم مربی از خرید" icon={Users}>
              <p className="-mt-2 text-[13px] leading-6 text-ink-2">
                با هر خرید هنرجو یا والد، سهم تعیین‌شده به کیف پول مربی‌های او واریز می‌شود (بین چند مربی مساوی تقسیم می‌شود) و با شرح کامل در تراکنش‌ها ثبت می‌شود. فقط برای خریدهای بعد از فعال‌سازی و فقط مربی‌هایی که بیش از ۷ روز با هنرجو مرتبط بوده‌اند. خرید فروشگاه فقط وقتی سهم دارد که از لینک فروشگاه همان مربی انجام شده باشد؛ درصد از کل مبلغ خرید حساب می‌شود و از سهم سکو (فروش خود سکو و کارمزد فروشندگان) بیشتر نمی‌شود. شهریه کلاس از پیش مستقیم به مربی می‌رسد. سهم صاحب کسب‌وکار و سایر ذی‌نفعان در صفحهٔ «سهم‌بری از خرید» تعریف می‌شود؛ مجموع درصدها نباید از ۱۰۰٪ بیشتر شود.
              </p>
              {CoachShareKinds.map((k) => {
                const row = form.share[k];
                const set = (p: Partial<typeof row>) => patch({ share: { ...form.share, [k]: { ...row, ...p } } });
                return (
                  <div key={k} className="rounded-control border border-line/70 p-3">
                    <Switch label={CoachShareKindLabels[k]} checked={row.enabled} onChange={(v) => set({ enabled: v })} />
                    <div className="mt-2 grid grid-cols-[1fr_1fr] gap-3">
                      <Field label="نوع سهم">
                        {(p) => (
                          <select {...p} className="h-12 w-full rounded-control border border-line bg-white px-3 text-sm" value={row.mode} onChange={(e) => set({ mode: e.target.value as CoachShareRule['mode'] })}>
                            <option value="percent">درصد از مبلغ خرید</option>
                            <option value="fixed">مبلغ ثابت (تومان)</option>
                          </select>
                        )}
                      </Field>
                      <Field label={row.mode === 'percent' ? 'درصد سهم' : 'مبلغ سهم'} error={shareErrors[k]}>
                        {(p) => <Input {...p} inputMode="numeric" dir="ltr" className="h-12 text-end" value={row.value} onChange={(e) => set({ value: e.target.value })} />}
                      </Field>
                    </div>
                  </div>
                );
              })}
            </Card>

            <Card title="ثبت‌نام و پشتیبانی" icon={UserPlus}>
              <div>
                <p className="text-sm font-bold text-ink">ثبت‌نام نقش‌ها</p>
                <p className="mt-1 text-[13px] text-ink-2">نقشی که بسته باشد درخواست جدید نمی‌پذیرد؛ درخواست‌های فعلی بررسی می‌شوند.</p>
                <div className="mt-2 divide-y divide-line">
                  {ROLE_ORDER.map((r) => (
                    <Switch key={r} label={`ثبت‌نام ${ROLE_LABEL[r]}`} checked={form.open[r]} onChange={(v) => patch({ open: { ...form.open, [r]: v } })} />
                  ))}
                </div>
              </div>
              <Field label="شمارهٔ پشتیبانی" optional error={errors.supportPhone}>
                {(p) => (
                  <Input {...p} inputMode="tel" dir="ltr" className="h-12 text-end" placeholder="۰۲۱۸۸۸۸۷۷۷۷" value={form.phone} onChange={(e) => patch({ phone: e.target.value })} />
                )}
              </Field>
            </Card>
          </div>

          {m.error && <FormAlert>{m.error.message}</FormAlert>}
          <div className="flex flex-wrap items-center justify-end gap-3 rounded-card border border-line/70 bg-white p-4 shadow-card">
            {saved && (
              <span role="status" className="me-auto inline-flex items-center gap-1.5 text-sm font-semibold text-success">
                <CheckCircle2 className="size-4" aria-hidden="true" />
                تنظیمات ذخیره شد.
              </span>
            )}
            <Button type="button" variant="outline" disabled={m.isPending} onClick={() => q.data && (setForm(fromSettings(q.data)), setErrors({}), setSaved(false))}>
              بازگردانی
            </Button>
            <Button type="submit" disabled={m.isPending}>
              {m.isPending ? <Loader2 className="animate-spin" aria-hidden="true" /> : <Settings2 aria-hidden="true" />}
              ذخیرهٔ تغییرات
            </Button>
          </div>
        </form>
      )}
    </div>
  );
}
