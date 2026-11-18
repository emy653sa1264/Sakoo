import {
  CoachShareKindLabels,
  CoachShareKinds,
  RevenueBeneficiaryKindLabels,
  RevenueBeneficiaryKinds,
  normalizeMobile,
  type CoachShareKind,
  type CoachShareRule,
  type RevenueBeneficiaryKind,
} from '@seko/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Loader2, Pencil, Plus, Trash2, Users } from 'lucide-react';
import { useState } from 'react';
import { Field, FormAlert } from '@/components/auth/fields';
import { EmptyState } from '@/components/common/EmptyState';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import {
  createRevenueShare,
  deleteRevenueShare,
  fetchRevenueShares,
  revenueShareKeys,
  updateRevenueShare,
  type RevenueBeneficiary,
  type RevenueBeneficiaryBody,
} from '@/features/admin/platform-api';
import { faMoney, faNum, parseFaNumber } from '@/lib/format';
import { cn } from '@/lib/utils';
import { ConfirmDialog, errText } from '../commerce/parts';

interface RuleDraft {
  enabled: boolean;
  mode: CoachShareRule['mode'];
  value: string;
}
interface Draft {
  name: string;
  kind: RevenueBeneficiaryKind;
  mobile: string;
  active: boolean;
  rules: Record<CoachShareKind, RuleDraft>;
}

const blankRule = (): RuleDraft => ({ enabled: false, mode: 'percent', value: '' });
const blank = (): Draft => ({
  name: '',
  kind: 'business_owner',
  mobile: '',
  active: true,
  rules: { shop_order: blankRule(), club_fee: blankRule() },
});
const toDraft = (b: RevenueBeneficiary): Draft => ({
  name: b.name,
  kind: b.kind,
  mobile: b.user?.mobile ?? '',
  active: b.active,
  rules: Object.fromEntries(
    CoachShareKinds.map((k) => [k, b.rules[k] ? { ...b.rules[k], value: faNum(String(b.rules[k]!.value)) } : blankRule()]),
  ) as Draft['rules'],
});

/** Validates the draft; returns the request body or a Persian error. */
function toBody(d: Draft): RevenueBeneficiaryBody | string {
  if (d.name.trim().length < 2) return 'نام ذی‌نفع را وارد کنید.';
  const mobile = normalizeMobile(d.mobile);
  if (!mobile) return 'شمارهٔ موبایل صاحب کیف پول معتبر نیست.';
  const rules: RevenueBeneficiaryBody['rules'] = {};
  for (const k of CoachShareKinds) {
    const r = d.rules[k];
    if (!r.enabled && !r.value.trim()) continue; // never configured
    const value = parseFaNumber(r.value);
    if (!Number.isInteger(value) || value < 1) return `مقدار سهم «${CoachShareKindLabels[k]}» باید عدد صحیح و بیشتر از صفر باشد.`;
    if (r.mode === 'percent' && value > 100) return `سهم درصدی «${CoachShareKindLabels[k]}» حداکثر ۱۰۰٪ است.`;
    rules[k] = { enabled: r.enabled, mode: r.mode, value };
  }
  return { name: d.name.trim(), kind: d.kind, mobile, active: d.active, rules };
}

const ruleText = (r: CoachShareRule) => (r.mode === 'percent' ? `${faNum(String(r.value))}٪` : faMoney(r.value));

function Editor({ initial, id, onDone }: { initial: Draft; id?: string; onDone: () => void }) {
  const qc = useQueryClient();
  const [d, setD] = useState(initial);
  const [error, setError] = useState('');
  const save = useMutation({
    mutationFn: (body: RevenueBeneficiaryBody) => (id ? updateRevenueShare(id, body) : createRevenueShare(body)),
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: revenueShareKeys.list() });
      onDone();
    },
  });
  const setRule = (k: CoachShareKind, p: Partial<RuleDraft>) => setD({ ...d, rules: { ...d.rules, [k]: { ...d.rules[k], ...p } } });

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const body = toBody(d);
    if (typeof body === 'string') return setError(body);
    setError('');
    save.mutate(body);
  };

  return (
    <form onSubmit={submit} noValidate aria-label={id ? 'ویرایش ذی‌نفع' : 'ذی‌نفع جدید'} className="space-y-4 rounded-card border border-primary/40 bg-white p-5 shadow-card">
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="نام یا عنوان" required>
          {(p) => <Input {...p} maxLength={80} className="h-12" value={d.name} onChange={(e) => setD({ ...d, name: e.target.value })} />}
        </Field>
        <Field label="نوع ذی‌نفع">
          {(p) => (
            <select {...p} className="h-12 w-full rounded-control border border-line bg-white px-3 text-sm" value={d.kind} onChange={(e) => setD({ ...d, kind: e.target.value as RevenueBeneficiaryKind })}>
              {RevenueBeneficiaryKinds.map((k) => (
                <option key={k} value={k}>
                  {RevenueBeneficiaryKindLabels[k]}
                </option>
              ))}
            </select>
          )}
        </Field>
        <Field label="موبایل صاحب کیف پول" required hint="سهم به کیف پول این کاربر واریز می‌شود؛ باید قبلاً در سکو ثبت‌نام کرده باشد.">
          {(p) => <Input {...p} inputMode="tel" dir="ltr" className="h-12 text-end" placeholder="۰۹۱۲۳۴۵۶۷۸۹" value={d.mobile} onChange={(e) => setD({ ...d, mobile: e.target.value })} />}
        </Field>
        <label className="flex items-center gap-2 self-end pb-3 text-sm font-semibold text-ink">
          <input type="checkbox" role="switch" className="size-4 accent-primary" checked={d.active} onChange={(e) => setD({ ...d, active: e.target.checked })} />
          فعال
        </label>
      </div>

      {CoachShareKinds.map((k) => {
        const r = d.rules[k];
        return (
          <fieldset key={k} className="rounded-control border border-line/70 p-3">
            <legend className="px-1 text-sm font-bold text-ink">{CoachShareKindLabels[k]}</legend>
            <label className="flex items-center gap-2 text-sm font-semibold text-ink">
              <input type="checkbox" role="switch" className="size-4 accent-primary" checked={r.enabled} onChange={(e) => setRule(k, { enabled: e.target.checked })} />
              {`سهم برای ${CoachShareKindLabels[k]} فعال باشد`}
            </label>
            <div className="mt-2 grid grid-cols-2 gap-3">
              <Field label={`نوع سهم (${CoachShareKindLabels[k]})`}>
                {(p) => (
                  <select {...p} className="h-12 w-full rounded-control border border-line bg-white px-3 text-sm" value={r.mode} onChange={(e) => setRule(k, { mode: e.target.value as RuleDraft['mode'] })}>
                    <option value="percent">درصد از مبلغ پایه</option>
                    <option value="fixed">مبلغ ثابت (تومان)</option>
                  </select>
                )}
              </Field>
              <Field label={`${r.mode === 'percent' ? 'درصد' : 'مبلغ'} سهم (${CoachShareKindLabels[k]})`}>
                {(p) => <Input {...p} inputMode="numeric" dir="ltr" className="h-12 text-end" value={r.value} onChange={(e) => setRule(k, { value: e.target.value })} />}
              </Field>
            </div>
          </fieldset>
        );
      })}

      {(error || save.error) && <FormAlert>{error || errText(save.error)}</FormAlert>}
      <div className="flex justify-end gap-3">
        <Button type="button" variant="outline" onClick={onDone} disabled={save.isPending}>
          انصراف
        </Button>
        <Button type="submit" disabled={save.isPending}>
          {save.isPending && <Loader2 className="animate-spin" aria-hidden="true" />}
          {id ? 'ذخیرهٔ تغییرات' : 'افزودن ذی‌نفع'}
        </Button>
      </div>
    </form>
  );
}

/** /admin/revenue-shares — who else earns a share of purchases (business owner, other parties); the coach rule is in settings. */
export default function RevenueSharesPage() {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: revenueShareKeys.list(), queryFn: fetchRevenueShares });
  const [editing, setEditing] = useState<{ id?: string; draft: Draft } | null>(null);
  const [removing, setRemoving] = useState<RevenueBeneficiary | null>(null);
  const remove = useMutation({
    mutationFn: (id: string) => deleteRevenueShare(id),
    onSuccess: async () => {
      setRemoving(null);
      await qc.invalidateQueries({ queryKey: revenueShareKeys.list() });
    },
  });

  return (
    <div className="space-y-5">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-[26px] leading-tight font-extrabold text-ink sm:text-h1">سهم‌بری از خرید</h1>
          <p className="mt-1 max-w-2xl text-sm leading-6 text-ink-2">
            علاوه بر سهم مربی (در «تنظیمات»)، سهم صاحب کسب‌وکار و هر شخص یا سازمان دیگر را به‌صورت درصد یا مبلغ ثابت تعیین کنید. سهم هر ذی‌نفع پس از هر خرید جدید به کیف پول او واریز و با شرح کامل ثبت می‌شود. مبنا همان سهمی است که سکو نگه می‌دارد؛ جمع سهم‌ها هرگز از آن بیشتر نمی‌شود (مجموع درصدها حداکثر ۱۰۰٪).
          </p>
        </div>
        {!editing && (
          <Button onClick={() => setEditing({ draft: blank() })}>
            <Plus aria-hidden="true" />
            ذی‌نفع جدید
          </Button>
        )}
      </header>

      {editing && <Editor key={editing.id ?? 'new'} initial={editing.draft} id={editing.id} onDone={() => setEditing(null)} />}

      {q.isError ? (
        <FormAlert>{q.error.message}</FormAlert>
      ) : !q.data ? (
        <Skeleton className="h-40 rounded-card" aria-busy="true" />
      ) : q.data.items.length === 0 ? (
        <EmptyState icon={Users} title="هنوز ذی‌نفعی تعریف نشده" description="با «ذی‌نفع جدید» سهم صاحب کسب‌وکار یا یک سازمان را اضافه کنید." />
      ) : (
        <ul className="space-y-3">
          {q.data.items.map((b) => (
            <li key={b.id} className={cn('rounded-card border border-line/70 bg-white p-4 shadow-card', !b.active && 'opacity-70')}>
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <p className="text-base font-extrabold text-ink">
                    {b.name} <span className="text-xs font-semibold text-ink-2">· {RevenueBeneficiaryKindLabels[b.kind]}</span>
                    {!b.active && <span className="ms-2 rounded-pill bg-line px-2 py-0.5 text-xs">غیرفعال</span>}
                  </p>
                  <p className="mt-1 text-[13px] text-ink-2">
                    کیف پول: {b.user?.name ?? 'کاربر'} · <span dir="ltr">{faNum(b.user?.mobile ?? '')}</span> · موجودی {faMoney(b.balance)}
                  </p>
                  <p className="mt-1 text-[13px] text-ink">
                    {CoachShareKinds.map((k) => `${CoachShareKindLabels[k]}: ${b.rules[k]?.enabled ? ruleText(b.rules[k]!) : 'بدون سهم'}`).join(' · ')}
                  </p>
                </div>
                <div className="flex gap-2">
                  <Button variant="outline" size="sm" aria-label={`ویرایش ${b.name}`} onClick={() => setEditing({ id: b.id, draft: toDraft(b) })}>
                    <Pencil aria-hidden="true" />
                    ویرایش
                  </Button>
                  <Button variant="outline" size="sm" aria-label={`حذف ${b.name}`} onClick={() => setRemoving(b)}>
                    <Trash2 aria-hidden="true" />
                    حذف
                  </Button>
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}

      <ConfirmDialog
        open={!!removing}
        onOpenChange={(o) => !o && setRemoving(null)}
        title="حذف ذی‌نفع؟"
        description="سهم‌های واریزشده در کیف پول او می‌ماند؛ خریدهای بعدی دیگر سهمی برایش ثبت نمی‌کنند."
        confirmLabel="حذف ذی‌نفع"
        danger
        busy={remove.isPending}
        error={remove.error ? errText(remove.error) : undefined}
        onConfirm={() => removing && remove.mutate(removing.id)}
      />
    </div>
  );
}
