import {
  CERTIFICATE_PRESET_LABEL,
  CertificatePresets,
  CertificateTemplateInput,
  INDICATOR_TYPE_LABEL,
  IndicatorTypes,
  type CertificatePreset,
  type IndicatorType,
} from '@seko/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { ArrowDown, ArrowUp, Award, Loader2, Plus, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { Field } from '@/components/auth/fields';
import { EmptyState } from '@/components/common/EmptyState';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { Textarea } from '@/components/ui/textarea';
import { clubKeys, createTemplate, deleteTemplate, updateTemplate, useAdminClubs, useTemplates } from '@/features/clubs/api';
import { CertificateCard } from '@/features/clubs/CertificateCard';
import type { Certificate, CertificateTemplate } from '@/features/clubs/types';
import { faInt } from '@/lib/format';
import { useDisciplines } from '@/lib/queries';
import { cn } from '@/lib/utils';
import { ImagesField } from '../commerce/ImagesField';
import { AdminCard, ConfirmDialog, errText } from '../commerce/parts';
import { ClubsAdminTabs } from './ClubsAdminTabs';

interface IndicatorRow {
  key: string;
  label: string;
  type: IndicatorType;
  unit: string;
}
interface Draft {
  preset: CertificatePreset;
  primaryColor: string;
  accentColor: string;
  logo: string[];
  heading: string;
  bodyText: string;
  indicators: IndicatorRow[];
}

const EMPTY: Draft = { preset: 'classic', primaryColor: '#1E3A8A', accentColor: '#E8A317', logo: [], heading: 'گواهی رسمی دستاورد', bodyText: '', indicators: [] };

const toDraft = (t: CertificateTemplate): Draft => ({
  preset: t.preset,
  primaryColor: t.primaryColor,
  accentColor: t.accentColor,
  logo: t.logoFileId ? [t.logoFileId] : [],
  heading: t.heading,
  bodyText: t.bodyText,
  indicators: t.indicators.map((i) => ({ key: i.key, label: i.label, type: i.type, unit: i.unit ?? '' })),
});

/** Keys are internal (values are stored under them), so admins never type one: the next free `indN` is used. */
const nextKey = (rows: IndicatorRow[]) => {
  let n = rows.length + 1;
  while (rows.some((r) => r.key === `ind${n}`)) n++;
  return `ind${n}`;
};

/** Body for the API; `error` is a Persian message for the first problem. */
export function toTemplateBody(d: Draft): { value?: Omit<CertificateTemplateInput, 'clubId' | 'disciplineId'>; error?: string } {
  const blank = d.indicators.findIndex((i) => i.label.trim().length < 2);
  if (blank >= 0) return { error: `عنوان شاخص ${faInt(blank + 1)} را (حداقل ۲ نویسه) بنویسید.` };
  const r = CertificateTemplateInput.omit({ clubId: true, disciplineId: true }).safeParse({
    preset: d.preset,
    primaryColor: d.primaryColor,
    accentColor: d.accentColor,
    logoFileId: d.logo[0] ?? null,
    heading: d.heading,
    bodyText: d.bodyText,
    indicators: d.indicators.map((i, order) => ({ key: i.key, label: i.label, type: i.type, ...(i.unit.trim() ? { unit: i.unit } : {}), order })),
  });
  if (r.success) return { value: r.data };
  const path = String(r.error.issues[0].path[0] ?? '');
  const msg: Record<string, string> = {
    heading: 'عنوان گواهی باید ۲ تا ۶۰ نویسه باشد.',
    bodyText: 'متن گواهی حداکثر ۳۰۰ نویسه است.',
    indicators: 'شاخص‌ها: عنوان ۲ تا ۴۰ نویسه، واحد حداکثر ۱۲ نویسه و حداکثر ۱۲ شاخص.',
  };
  return { error: msg[path] ?? r.error.issues[0].message };
}

const SAMPLE: Certificate = {
  code: 'SK-000-0001',
  status: 'active',
  holderName: 'نام دارندهٔ گواهی',
  clubTitle: 'نام کلوب',
  clubSlug: 'preview',
  disciplineId: '',
  discipline: 'رشته',
  level: 'سطح دستاورد',
  issuedAt: new Date().toISOString(),
  qrPayload: 'https://seko.ir/verify-certificate/SK-000-0001',
};

function ColorField({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  return (
    <Field label={label}>
      {(p) => (
        <div className="flex items-center gap-2">
          <input type="color" aria-label={`${label} (انتخاب‌گر)`} value={/^#[0-9a-f]{6}$/i.test(value) ? value : '#000000'} onChange={(e) => onChange(e.target.value)} className="size-11 shrink-0 cursor-pointer rounded-control border border-line bg-white p-1" />
          <Input {...p} dir="ltr" className="h-11 text-left" value={value} onChange={(e) => onChange(e.target.value)} maxLength={7} />
        </div>
      )}
    </Field>
  );
}

function Editor({ clubId, disciplineId, template }: { clubId: string; disciplineId: string; template?: CertificateTemplate }) {
  const qc = useQueryClient();
  const [d, setD] = useState<Draft>(template ? toDraft(template) : EMPTY);
  const [error, setError] = useState<string>();
  const [confirmDelete, setConfirmDelete] = useState(false);
  const set = (p: Partial<Draft>) => setD((cur) => ({ ...cur, ...p }));
  const setRow = (i: number, p: Partial<IndicatorRow>) => set({ indicators: d.indicators.map((r, j) => (j === i ? { ...r, ...p } : r)) });
  const move = (i: number, by: -1 | 1) => {
    const rows = [...d.indicators];
    [rows[i], rows[i + by]] = [rows[i + by], rows[i]];
    set({ indicators: rows });
  };
  const done = () => void qc.invalidateQueries({ queryKey: clubKeys.templates });

  const save = useMutation({
    mutationFn: (body: NonNullable<ReturnType<typeof toTemplateBody>['value']>) =>
      template ? updateTemplate(template.id, body) : createTemplate({ clubId, disciplineId, ...body }),
    onSuccess: () => {
      done();
      toast.success(template ? 'قالب ذخیره شد.' : 'قالب ساخته شد.');
    },
    onError: (e) => setError(errText(e)),
  });
  const remove = useMutation({
    mutationFn: () => deleteTemplate(template!.id),
    onSuccess: () => {
      done();
      setConfirmDelete(false);
      toast.success('قالب حذف شد؛ گواهی‌های صادرشده بدون تغییر می‌مانند.');
    },
    onError: (e) => setError(errText(e)),
  });

  const submit = () => {
    const { value, error } = toTemplateBody(d);
    setError(error);
    if (value) save.mutate(value);
  };

  const preview: Certificate = {
    ...SAMPLE,
    theme: { preset: d.preset, primaryColor: d.primaryColor, accentColor: d.accentColor, heading: d.heading || EMPTY.heading, ...(d.logo[0] ? { logoFileId: d.logo[0] } : {}), ...(d.bodyText ? { bodyText: d.bodyText } : {}) },
    indicators: d.indicators
      .filter((i) => i.label.trim())
      .map((i, n) => ({ key: i.key, label: i.label, type: i.type, ...(i.unit.trim() ? { unit: i.unit } : {}), value: i.type === 'text' ? 'نمونه' : [120, 45, 8, 3][n % 4] })),
  };

  return (
    <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
      <div className="space-y-5">
        <AdminCard className="space-y-4 p-4 sm:p-6">
          <h2 className="text-base font-extrabold text-ink">ظاهر گواهی</h2>
          <div role="radiogroup" aria-label="طرح گواهی" className="grid grid-cols-3 gap-2">
            {CertificatePresets.map((p) => (
              <button
                key={p}
                type="button"
                role="radio"
                aria-checked={d.preset === p}
                onClick={() => set({ preset: p })}
                className={cn('h-11 rounded-control border text-sm font-bold', d.preset === p ? 'border-primary bg-primary-50 text-primary' : 'border-line bg-white text-ink-2 hover:text-ink')}
              >
                {CERTIFICATE_PRESET_LABEL[p]}
              </button>
            ))}
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <ColorField label="رنگ اصلی" value={d.primaryColor} onChange={(v) => set({ primaryColor: v })} />
            <ColorField label="رنگ تأکید" value={d.accentColor} onChange={(v) => set({ accentColor: v })} />
          </div>
          <Field label="عنوان گواهی">{(p) => <Input {...p} className="h-11" maxLength={60} value={d.heading} onChange={(e) => set({ heading: e.target.value })} />}</Field>
          <Field label="متن گواهی" optional hint="اگر خالی بماند، متن استاندارد سکو نوشته می‌شود.">
            {(p) => <Textarea {...p} rows={3} maxLength={300} value={d.bodyText} onChange={(e) => set({ bodyText: e.target.value })} />}
          </Field>
          <div className="space-y-2">
            <p className="text-sm font-bold text-ink">
              لوگو <span className="text-xs font-normal text-ink-2">(اختیاری؛ به‌جای لوگوی سکو)</span>
            </p>
            <ImagesField value={d.logo} onChange={(ids) => set({ logo: ids.slice(-1) })} max={1} label="بارگذاری لوگو" />
          </div>
        </AdminCard>

        <AdminCard className="space-y-3 p-4 sm:p-6">
          <div className="flex items-center justify-between gap-3">
            <h2 className="text-base font-extrabold text-ink">شاخص‌ها</h2>
            <Button type="button" size="sm" variant="outline" disabled={d.indicators.length >= 12} onClick={() => set({ indicators: [...d.indicators, { key: nextKey(d.indicators), label: '', type: 'number', unit: '' }] })}>
              <Plus aria-hidden="true" />
              افزودن شاخص
            </Button>
          </div>
          <p className="text-[13px] leading-6 text-ink-2">هنگام صدور گواهی، مقدار هر شاخص را وارد می‌کنید و روی همان گواهی ثبت می‌شود.</p>
          {d.indicators.length === 0 && <p className="rounded-control bg-surface p-3 text-[13px] text-ink-2">شاخصی تعریف نشده؛ گواهی بدون بخش شاخص صادر می‌شود.</p>}
          <ul className="space-y-3">
            {d.indicators.map((row, i) => (
              <li key={row.key} className="grid gap-2 rounded-card border border-line p-3 sm:grid-cols-[1fr_130px_90px_auto]">
                <Input aria-label={`عنوان شاخص ${i + 1}`} placeholder="عنوان، مثلاً تعداد روپایی موفق" value={row.label} maxLength={40} onChange={(e) => setRow(i, { label: e.target.value })} className="h-10" />
                <select aria-label={`نوع شاخص ${i + 1}`} value={row.type} onChange={(e) => setRow(i, { type: e.target.value as IndicatorType })} className="h-10 rounded-control border border-line bg-white px-2 text-sm">
                  {IndicatorTypes.map((t) => (
                    <option key={t} value={t}>
                      {INDICATOR_TYPE_LABEL[t]}
                    </option>
                  ))}
                </select>
                <Input aria-label={`واحد شاخص ${i + 1}`} placeholder="واحد" value={row.unit} maxLength={12} onChange={(e) => setRow(i, { unit: e.target.value })} className="h-10" disabled={row.type === 'angle'} />
                <div className="flex gap-1">
                  <Button type="button" size="icon-sm" variant="ghost" aria-label={`بالا بردن شاخص ${i + 1}`} disabled={i === 0} onClick={() => move(i, -1)}>
                    <ArrowUp aria-hidden="true" />
                  </Button>
                  <Button type="button" size="icon-sm" variant="ghost" aria-label={`پایین بردن شاخص ${i + 1}`} disabled={i === d.indicators.length - 1} onClick={() => move(i, 1)}>
                    <ArrowDown aria-hidden="true" />
                  </Button>
                  <Button type="button" size="icon-sm" variant="ghost" aria-label={`حذف شاخص ${i + 1}`} onClick={() => set({ indicators: d.indicators.filter((_, j) => j !== i) })}>
                    <Trash2 className="text-danger" aria-hidden="true" />
                  </Button>
                </div>
              </li>
            ))}
          </ul>
        </AdminCard>

        {error && (
          <p role="alert" className="text-[13px] text-danger">
            {error}
          </p>
        )}
        <div className="flex flex-wrap justify-end gap-2">
          {template && (
            <Button type="button" variant="outline" onClick={() => setConfirmDelete(true)}>
              <Trash2 aria-hidden="true" />
              حذف قالب
            </Button>
          )}
          <Button type="button" onClick={submit} disabled={save.isPending}>
            {save.isPending && <Loader2 className="animate-spin" aria-hidden="true" />}
            {template ? 'ذخیرهٔ قالب' : 'ساخت قالب'}
          </Button>
        </div>
      </div>

      <section aria-label="پیش‌نمایش گواهی" className="space-y-2 xl:sticky xl:top-4">
        <h2 className="text-base font-extrabold text-ink">پیش‌نمایش</h2>
        <CertificateCard cert={preview} />
      </section>

      <ConfirmDialog
        open={confirmDelete}
        onOpenChange={setConfirmDelete}
        title="حذف قالب گواهی؟"
        description="گواهی‌های صادرشده تغییری نمی‌کنند. گواهی‌های بعدی این رشته با ظاهر پیش‌فرض صادر می‌شوند."
        confirmLabel="حذف قالب"
        danger
        busy={remove.isPending}
        onConfirm={() => remove.mutate()}
      />
    </div>
  );
}

/** `/admin/clubs/templates` — the default certificate template of each (professional club × discipline). */
export default function CertificateTemplatesPage() {
  const clubs = useAdminClubs();
  const disciplines = useDisciplines();
  const templates = useTemplates();
  const [clubId, setClubId] = useState('');
  const [disciplineId, setDisciplineId] = useState('');
  const template = templates.data?.find((t) => t.clubId === clubId && t.disciplineId === disciplineId);
  const clubName = (id: string) => clubs.data?.find((c) => c.id === id)?.title ?? '';

  return (
    <div className="space-y-5 lg:space-y-6">
      <header>
        <h1 className="text-[26px] leading-tight font-extrabold text-ink sm:text-h1">قالب گواهی</h1>
        <p className="mt-1 text-sm text-ink-2">برای هر کلوب و رشته یک قالب پیش‌فرض بسازید: طرح و رنگ گواهی و شاخص‌هایی که هنگام صدور ثبت می‌شوند.</p>
      </header>
      <ClubsAdminTabs />

      <AdminCard className="grid gap-4 p-4 sm:grid-cols-2 sm:p-6">
        <Field label="کلوب">
          {(p) => (
            <select {...p} value={clubId} onChange={(e) => setClubId(e.target.value)} className="h-11 w-full rounded-control border border-line bg-white px-3 text-sm">
              <option value="">انتخاب کلوب…</option>
              {clubs.data?.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.title}
                </option>
              ))}
            </select>
          )}
        </Field>
        <Field label="رشته">
          {(p) => (
            <select {...p} value={disciplineId} onChange={(e) => setDisciplineId(e.target.value)} className="h-11 w-full rounded-control border border-line bg-white px-3 text-sm">
              <option value="">انتخاب رشته…</option>
              {disciplines.data?.map((x) => (
                <option key={x.id} value={x.id}>
                  {x.name}
                </option>
              ))}
            </select>
          )}
        </Field>
        {!!templates.data?.length && (
          <div className="flex flex-wrap gap-2 sm:col-span-2" aria-label="قالب‌های موجود">
            {templates.data.map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => (setClubId(t.clubId), setDisciplineId(t.disciplineId))}
                className="rounded-pill border border-line bg-surface px-3 py-1 text-[13px] font-semibold text-ink hover:border-primary"
              >
                {`${clubName(t.clubId) || 'کلوب'} · ${t.disciplineName}`}
              </button>
            ))}
          </div>
        )}
      </AdminCard>

      {templates.isLoading || clubs.isLoading ? (
        <Skeleton className="h-64 rounded-card" />
      ) : templates.error ? (
        <p role="alert" className="text-sm text-danger">
          {errText(templates.error)}
        </p>
      ) : !clubId || !disciplineId ? (
        <EmptyState icon={Award} title="کلوب و رشته را انتخاب کنید" description="قالب هر کلوب و رشته جداگانه ذخیره می‌شود." />
      ) : (
        <Editor key={template?.id ?? `new-${clubId}-${disciplineId}`} clubId={clubId} disciplineId={disciplineId} template={template} />
      )}
    </div>
  );
}
