import { ProClubInput, toAsciiDigits } from '@seko/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { ArrowRight, Loader2, SearchX } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { toast } from 'sonner';
import { Field } from '@/components/auth/fields';
import { EmptyState } from '@/components/common/EmptyState';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { Textarea } from '@/components/ui/textarea';
import { createClub, updateClub, useAdminClubs } from '@/features/clubs/api';
import type { AdminProClub } from '@/features/clubs/types';
import { MoneyInput } from '@/features/commerce/MoneyInput';
import { ApiError } from '@/lib/api';
import { faInt, faNum, parseFaNumber } from '@/lib/format';
import { Switch } from '../commerce/ImagesField';
import { AdminCard, errText } from '../commerce/parts';
import { invalidateClubs, MANAGE_PATH, PublishedBadge } from './ClubsManagePage';

/* ---------- draft ↔ input ---------- */

export interface ClubDraft {
  title: string;
  englishTitle: string;
  slug: string;
  certificatePrefix: string;
  level: string;
  description: string;
  fee: number | null;
  reviewDays: string;
  requirements: string;
  videoStandards: string;
  published: boolean;
}
type Key = keyof ProClubInput;
export type ClubErrors = Partial<Record<Key | 'form', string>>;

const EMPTY: ClubDraft = {
  title: '',
  englishTitle: '',
  slug: '',
  certificatePrefix: '',
  level: '',
  description: '',
  fee: null,
  reviewDays: '7',
  requirements: '',
  videoStandards: '',
  published: false,
};

const toDraft = (c: AdminProClub): ClubDraft => ({
  title: c.title,
  englishTitle: c.englishTitle ?? '',
  slug: c.slug,
  certificatePrefix: c.certificatePrefix,
  level: c.level,
  description: c.description,
  fee: c.fee,
  reviewDays: String(c.reviewDays),
  requirements: c.requirements.join('\n'),
  videoStandards: c.videoStandards.join('\n'),
  published: c.published,
});

const lines = (s: string) =>
  s
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);

const LIST_RULE = 'هر مورد ۲ تا ۲۰۰ نویسه؛ حداکثر ۱۰ مورد (هر مورد در یک خط).';
/** Persian messages for zod's generic issues (slug / prefix keep the schema's own message). */
const FIELD_MSG: Partial<Record<Key, string>> = {
  title: 'عنوان باید ۲ تا ۸۰ نویسه باشد.',
  englishTitle: 'عنوان انگلیسی حداکثر ۸۰ نویسه است.',
  description: 'توضیحات باید ۱۰ تا ۲۰۰۰ نویسه باشد.',
  level: 'سطح باید ۲ تا ۸۰ نویسه باشد.',
  fee: 'حق عضویت را به تومان وارد کنید (برای کلوب رایگان ۰).',
  reviewDays: 'مهلت داوری عددی بین ۱ تا ۶۰ روز است.',
  requirements: LIST_RULE,
  videoStandards: LIST_RULE,
};

/** Validates the draft with the shared `ProClubInput` schema (same rules as the API). */
export function toClubInput(d: ClubDraft): { value?: ProClubInput; errors: ClubErrors } {
  const days = parseFaNumber(d.reviewDays);
  const englishTitle = d.englishTitle.trim();
  const r = ProClubInput.safeParse({
    title: d.title,
    englishTitle: englishTitle || undefined,
    slug: d.slug.trim(),
    certificatePrefix: d.certificatePrefix.trim(),
    level: d.level,
    description: d.description,
    fee: d.fee ?? undefined,
    reviewDays: days, // NaN when empty or not a number: rejected, not defaulted to 7
    requirements: lines(d.requirements),
    videoStandards: lines(d.videoStandards),
    published: d.published,
  });
  if (r.success) return { value: r.data, errors: {} };
  const errors: ClubErrors = {};
  for (const issue of r.error.issues) {
    const key = issue.path[0] as Key;
    if (errors[key]) continue;
    const line = typeof issue.path[1] === 'number' ? `مورد ${faInt(issue.path[1] + 1)}: ` : '';
    errors[key] = key === 'slug' || key === 'certificatePrefix' ? issue.message : line + (FIELD_MSG[key] ?? issue.message);
  }
  return { errors };
}

/** Fields that differ from the saved club (the PATCH body). A cleared English title is sent as ''. */
export function clubDiff(input: ProClubInput, c: AdminProClub): Partial<ProClubInput> {
  const next: ProClubInput = { ...input, englishTitle: input.englishTitle ?? '' };
  const saved: Record<string, unknown> = { ...c, englishTitle: c.englishTitle ?? '' };
  const out: Partial<ProClubInput> = {};
  for (const k of Object.keys(next) as Key[]) {
    if (JSON.stringify(next[k]) !== JSON.stringify(saved[k])) (out as Record<string, unknown>)[k] = next[k];
  }
  return out;
}

/** API error codes that belong to one field. */
const FIELD_CODES: Record<string, Key> = {
  CLUB_SLUG_TAKEN: 'slug',
  CERTIFICATE_PREFIX_TAKEN: 'certificatePrefix',
  CERTIFICATE_PREFIX_LOCKED: 'certificatePrefix',
};

/* ---------- form ---------- */

function ClubForm({ club }: { club?: AdminProClub }) {
  const qc = useQueryClient();
  const navigate = useNavigate();
  const [d, setD] = useState<ClubDraft>(club ? toDraft(club) : EMPTY);
  const [errors, setErrors] = useState<ClubErrors>({});
  const set = (p: Partial<ClubDraft>) => setD((cur) => ({ ...cur, ...p }));
  const prefixLocked = !!club?.prefixLocked;

  const save = useMutation({
    mutationFn: (body: ProClubInput | Partial<ProClubInput>) => (club ? updateClub(club.id, body) : createClub(body as ProClubInput)),
    onSuccess: (c) => {
      invalidateClubs(qc);
      toast.success(club ? `تغییرات «${c.title}» ذخیره شد.` : `کلوب «${c.title}» ساخته شد.`);
      navigate(MANAGE_PATH);
    },
    onError: (e) => {
      const field = e instanceof ApiError ? FIELD_CODES[e.code] : undefined;
      setErrors(field ? { [field]: e.message } : { form: errText(e) });
    },
  });

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const { value, errors } = toClubInput(d);
    setErrors(errors);
    if (!value) return;
    if (!club) return save.mutate(value);
    const patch = clubDiff(value, club);
    if (!Object.keys(patch).length) {
      toast.info('تغییری برای ذخیره نبود.');
      return navigate(MANAGE_PATH);
    }
    save.mutate(patch);
  };

  return (
    <form onSubmit={submit} noValidate className="space-y-5">
      <AdminCard className="grid gap-4 p-4 sm:grid-cols-2 sm:p-6">
        <h2 className="text-base font-extrabold text-ink sm:col-span-2">مشخصات کلوب</h2>
        <Field label="عنوان" required error={errors.title} hint="مثال: کلوب ۱۸۰ درجه‌ای‌ها">
          {(p) => <Input {...p} className="h-11" maxLength={80} value={d.title} onChange={(e) => set({ title: e.target.value })} />}
        </Field>
        <Field label="عنوان انگلیسی" optional error={errors.englishTitle}>
          {(p) => <Input {...p} className="h-11 text-end" dir="ltr" maxLength={80} value={d.englishTitle} onChange={(e) => set({ englishTitle: e.target.value })} />}
        </Field>
        <Field
          label="شناسهٔ نشانی (slug)" required
          error={errors.slug}
          hint={
            <>
              بخشی از نشانی صفحهٔ کلوب در سایت: <bdi dir="ltr">professional-clubs/{d.slug || '180'}</bdi> — فقط حروف کوچک انگلیسی، عدد و خط تیره.
            </>
          }
        >
          {(p) => <Input {...p} className="h-11 text-end" dir="ltr" maxLength={40} value={d.slug} onChange={(e) => set({ slug: toAsciiDigits(e.target.value).toLowerCase() })} />}
        </Field>
        <Field
          label="پیشوند شمارهٔ گواهی" required
          error={errors.certificatePrefix}
          hint={
            prefixLocked ? (
              'این کلوب گواهی صادر کرده است؛ پیشوند دیگر قابل تغییر نیست.'
            ) : (
              <>
                شمارهٔ گواهی: شناسهٔ سایت، نام کوتاه کلوب، کد ملی و سال شمسی صدور؛ با پیشوند <bdi dir="ltr">SK-k180</bdi> گواهی‌ها مثلاً <bdi dir="ltr">SK-k180-2280455322-1405</bdi> شماره می‌خورند. پس از صدور اولین گواهی قفل می‌شود.
              </>
            )
          }
        >
          {(p) => (
            <Input
              {...p}
              className="h-11 text-end read-only:bg-surface read-only:text-ink-2"
              dir="ltr"
              maxLength={11}
              readOnly={prefixLocked}
              value={d.certificatePrefix}
              onChange={(e) => set({ certificatePrefix: toAsciiDigits(e.target.value).toUpperCase() })}
            />
          )}
        </Field>
        <Field label="سطح (روی گواهی نوشته می‌شود)" required error={errors.level} hint="مثال: اسپلیت کامل ۱۸۰ درجه" className="sm:col-span-2">
          {(p) => <Input {...p} className="h-11" maxLength={80} value={d.level} onChange={(e) => set({ level: e.target.value })} />}
        </Field>
        <Field label="توضیحات" required error={errors.description} className="sm:col-span-2">
          {(p) => <Textarea {...p} rows={4} maxLength={2000} value={d.description} onChange={(e) => set({ description: e.target.value })} />}
        </Field>
        <Field label="حق عضویت" required error={errors.fee} hint="به تومان؛ برای کلوب رایگان ۰ بنویسید.">
          {(p) => <MoneyInput {...p} className="h-11" value={d.fee} onChange={(n) => set({ fee: n })} />}
        </Field>
        <Field label="مهلت داوری (روز)" required error={errors.reviewDays} hint="از ۱ تا ۶۰ روز پس از ارسال ویدیو.">
          {(p) => <Input {...p} className="h-11 text-end" dir="ltr" inputMode="numeric" maxLength={3} value={faNum(d.reviewDays)} onChange={(e) => set({ reviewDays: e.target.value })} />}
        </Field>
      </AdminCard>

      <AdminCard className="grid gap-4 p-4 sm:grid-cols-2 sm:p-6">
        <h2 className="text-base font-extrabold text-ink sm:col-span-2">شرایط و استاندارد ویدیو</h2>
        <Field label="شرایط عضویت" optional error={errors.requirements} hint="هر شرط در یک خط؛ حداکثر ۱۰ مورد.">
          {(p) => <Textarea {...p} rows={6} value={d.requirements} onChange={(e) => set({ requirements: e.target.value })} />}
        </Field>
        <Field label="استانداردهای ویدیو" optional error={errors.videoStandards} hint="هر استاندارد در یک خط؛ حداکثر ۱۰ مورد.">
          {(p) => <Textarea {...p} rows={6} value={d.videoStandards} onChange={(e) => set({ videoStandards: e.target.value })} />}
        </Field>
      </AdminCard>

      <AdminCard className="flex flex-wrap items-center gap-3 p-4 sm:p-6">
        <Switch checked={d.published} onChange={(v) => set({ published: v })} label="انتشار در سایت" />
        <span className="text-sm font-bold text-ink">انتشار در سایت</span>
        <PublishedBadge published={d.published} />
        <span className="basis-full text-[13px] text-ink-2">کلوب پیش‌نویس در فهرست عمومی کلوب‌ها دیده نمی‌شود و کسی نمی‌تواند عضو آن شود.</span>
      </AdminCard>

      {errors.form && (
        <p role="alert" className="text-[13px] text-danger">
          {errors.form}
        </p>
      )}
      <div className="flex justify-end gap-2">
        <Button type="button" variant="outline" onClick={() => navigate(MANAGE_PATH)}>
          انصراف
        </Button>
        <Button type="submit" disabled={save.isPending}>
          {save.isPending && <Loader2 className="animate-spin" aria-hidden="true" />}
          {club ? 'ذخیرهٔ تغییرات' : 'ساخت کلوب'}
        </Button>
      </div>
    </form>
  );
}

/** `/admin/clubs/manage/new` and `/admin/clubs/manage/:clubId` — create or edit a professional club. */
export default function ClubFormPage() {
  const { clubId } = useParams();
  const isNew = !clubId || clubId === 'new';
  const q = useAdminClubs();
  const club = isNew ? undefined : q.data?.find((c) => c.id === clubId);

  return (
    <div className="mx-auto max-w-4xl space-y-5">
      <Link to={MANAGE_PATH} className="inline-flex items-center gap-1 text-sm font-bold text-ink-2 hover:text-primary">
        <ArrowRight className="size-4" aria-hidden="true" />
        مدیریت کلوب‌ها
      </Link>
      <h1 className="text-[26px] leading-tight font-extrabold text-ink sm:text-h1">{isNew ? 'کلوب جدید' : club ? `ویرایش ${club.title}` : 'ویرایش کلوب'}</h1>
      {isNew ? (
        <ClubForm />
      ) : q.isLoading ? (
        <Skeleton className="h-96 rounded-card" />
      ) : q.error ? (
        <p role="alert" className="text-sm text-danger">
          {errText(q.error)}
        </p>
      ) : club ? (
        <ClubForm key={club.id} club={club} />
      ) : (
        <EmptyState icon={SearchX} title="کلوب یافت نشد" action={<Button asChild variant="outline"><Link to={MANAGE_PATH}>بازگشت به فهرست</Link></Button>} />
      )}
    </div>
  );
}
