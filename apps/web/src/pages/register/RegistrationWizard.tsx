import { ApplicantRoles, formatJalali, type ApplicantRole } from '@seko/shared';
import { Check } from 'lucide-react';
import { useEffect, useState, type ReactNode } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { toast } from 'sonner';
import { AuthShell } from '@/components/auth/AuthShell';
import { FormAlert } from '@/components/auth/fields';
import { REQUIRED_LABEL } from '@/components/common/RequiredMark';
import { Stepper } from '@/components/common/Stepper';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { api, ApiError, type Me } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { faNum } from '@/lib/format';
import { nameOf, useCities, useDisciplines, useMyIdentity, useProvinces } from '@/lib/queries';
import {
  buildPayload,
  clearDraft,
  docsInStep,
  DOCS,
  emptyDraft,
  FIELD_LABEL,
  infoFieldsOf,
  loadDraft,
  NATIONAL_ID_ERRORS,
  RELATION_LABEL,
  ROLE_INFO,
  ROLE_ORDER,
  saveDraft,
  STEP_LABEL,
  stepsFor,
  validateStep,
  type Draft,
  type StepKey,
} from '@/lib/registration';
import { cn } from '@/lib/utils';
import { CoachStep } from './CoachStep';
import { DocField } from './DocField';
import { InfoFields } from './InfoFields';

/** Roles the user cannot apply for now (already approved or an application is open). */
export function blockedRoles(user: Me): Set<ApplicantRole> {
  return new Set(
    user.roles.filter((r) => r.status !== 'rejected' && (ApplicantRoles as readonly string[]).includes(r.role)).map((r) => r.role as ApplicantRole),
  );
}

const BLOCK_LABEL = { approved: 'فعال', pending: 'در انتظار بررسی', correction_required: 'نیاز به اصلاح' } as const;

function initialState(user: Me, roleParam: string | null): { draft: Draft; step: number } {
  const saved = loadDraft(user.id);
  if (saved) return { draft: saved.draft, step: Math.min(Math.max(saved.step, 0), stepsFor(saved.draft.role).length - 1) };
  const blocked = blockedRoles(user);
  const wanted = ROLE_ORDER.find((r) => r === roleParam && !blocked.has(r));
  // A role chosen before signing up (/register?role=…) skips the role step; «بازگشت» still reaches it.
  if (wanted) return { draft: emptyDraft(wanted), step: 1 };
  return { draft: emptyDraft(ROLE_ORDER.find((r) => !blocked.has(r)) ?? 'coach'), step: 0 };
}

/** Board 03: role selection then the role's 4-step form with progress bar, review and submit. */
export function RegistrationWizard() {
  const { user, refreshMe } = useAuth();
  const me = user!;
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const [init] = useState(() => initialState(me, params.get('role')));
  const [draft, setDraft] = useState<Draft>(init.draft);
  const [index, setIndex] = useState(init.step);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [serverError, setServerError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [coachMode, setCoachMode] = useState<'search' | 'code'>(init.draft.coachCode && !init.draft.coach ? 'code' : 'search');

  // Identity is entered once: prefill it from the account; once verified it is locked (the server ignores edits anyway).
  const identity = useMyIdentity().data;
  const identityLocked = !!identity?.locked;
  useEffect(() => {
    if (!identity) return;
    setDraft((d) => {
      const pick = (k: 'firstName' | 'lastName' | 'nationalId') => (identity.locked || !d[k] ? identity[k] || d[k] : d[k]);
      return { ...d, firstName: pick('firstName'), lastName: pick('lastName'), nationalId: pick('nationalId'), birthDate: identity.birthDate ?? d.birthDate };
    });
  }, [identity]);

  const blocked = blockedRoles(me);
  const steps = stepsFor(draft.role);
  const step = steps[index];
  const roleTitle = ROLE_INFO[draft.role].title;

  const update = (patch: Partial<Draft>) => {
    setDraft((d) => ({ ...d, ...patch }));
    setErrors((e) => {
      const next = { ...e };
      for (const k of Object.keys(patch)) delete next[k];
      return next;
    });
  };

  const goTo = (i: number) => {
    setIndex(i);
    setErrors({});
    setServerError('');
    window.scrollTo?.({ top: 0 });
  };

  function next() {
    const errs = validateStep(draft.role, step, draft, me.mobile);
    setErrors(errs);
    if (Object.keys(errs).length) return;
    saveDraft(me.id, draft, index + 1);
    goTo(index + 1);
  }

  async function submit() {
    const errs = validateStep(draft.role, 'review', draft);
    setErrors(errs);
    if (Object.keys(errs).length) return;
    // A restored draft comes back without its identity fields.
    const missing = validateStep(draft.role, 'info', draft, me.mobile);
    if (Object.keys(missing).length) {
      goTo(steps.indexOf('info'));
      setErrors(missing);
      return;
    }
    setSubmitting(true);
    setServerError('');
    try {
      const res = await api<{ id: string; trackingCode: string }>('/registrations', { method: 'POST', body: buildPayload(draft) });
      clearDraft(me.id);
      await refreshMe();
      navigate(`/register/status?new=${encodeURIComponent(res.id)}`, { replace: true });
    } catch (e) {
      if (e instanceof ApiError && e.code === 'COACH_NOT_FOUND') {
        goTo(steps.indexOf('coach'));
        setCoachMode('code');
        setErrors({ coachCode: e.message });
      } else if (e instanceof ApiError && NATIONAL_ID_ERRORS.has(e.code)) {
        goTo(steps.indexOf('info'));
        setErrors({ nationalId: e.message });
      } else setServerError(e instanceof ApiError ? e.message : 'ارسال انجام نشد. دوباره تلاش کنید.');
    } finally {
      setSubmitting(false);
    }
  }

  function saveNow() {
    saveDraft(me.id, draft, index);
    toast.success('پیش‌نویس ذخیره شد.');
  }

  const docs = docsInStep(draft.role, step);
  const docsMissing = docs.some((d) => !d.optional && !draft[d.field]);

  let actions: ReactNode;
  if (step === 'role') {
    actions = (
      <Button className="w-full" disabled={blocked.has(draft.role)} onClick={next}>
        {`ادامه به‌عنوان ${roleTitle}`}
      </Button>
    );
  } else if (step === 'review') {
    actions = (
      <Button className="w-full" disabled={submitting} onClick={() => void submit()}>
        {submitting ? 'در حال ارسال…' : 'ارسال برای بررسی'}
      </Button>
    );
  } else if (step === 'docs') {
    actions = (
      <Button className="w-full" disabled={docsMissing} onClick={next}>
        {docsMissing ? 'ادامه پس از اتمام بارگذاری' : 'ادامه'}
      </Button>
    );
  } else {
    const label = step === 'coach' && coachMode === 'search' && draft.coach ? `انتخاب ${draft.coach.name}` : 'ادامه';
    actions = (
      <div className="flex gap-3">
        <Button variant="outline" className="w-28 shrink-0" onClick={saveNow}>
          ذخیره
        </Button>
        <Button className="flex-1" onClick={next}>
          {label}
        </Button>
      </div>
    );
  }

  return (
    <AuthShell
      title={step === 'role' ? 'ثبت‌نام' : `ثبت‌نام ${roleTitle}`}
      onBack={() => (index > 0 ? goTo(index - 1) : navigate('/'))}
      actions={actions}
    >
      <Stepper steps={steps.map((s) => STEP_LABEL[s])} current={index} variant="bar" doneTone="primary" className="mt-1" />
      <div className="mt-6">
        {step === 'role' && (
          <RoleStep
            value={draft.role}
            blocked={me}
            onChange={(role) => update({ role })}
          />
        )}
        {step === 'info' && (
          <div className="space-y-5">
            <InfoFields role={draft.role} draft={draft} errors={errors} onChange={update} identityLocked={identityLocked} birthDateLocked={!!identity?.birthDate} />
            {docs.map((d) => (
              <DocField
                key={d.field}
                spec={d}
                fileId={draft[d.field]}
                meta={draft.files[d.field]}
                error={errors[d.field]}
                onUploaded={(id, meta) => update({ [d.field]: id, files: { ...draft.files, [d.field]: meta } })}
                onCleared={() => update({ [d.field]: '' })}
              />
            ))}
          </div>
        )}
        {step === 'docs' && (
          <div className="space-y-4">
            {docs.map((d) => (
              <DocField
                key={d.field}
                spec={d}
                fileId={draft[d.field]}
                meta={draft.files[d.field]}
                error={errors[d.field]}
                onUploaded={(id, meta) => update({ [d.field]: id, files: { ...draft.files, [d.field]: meta } })}
                onCleared={() => update({ [d.field]: '' })}
              />
            ))}
          </div>
        )}
        {step === 'coach' && (
          <CoachStep draft={draft} error={errors.coachCode} onChange={update} mode={coachMode} onModeChange={setCoachMode} />
        )}
        {step === 'review' && (
          <ReviewStep
            draft={draft}
            error={errors.termsAccepted}
            onEdit={(s) => goTo(steps.indexOf(s))}
            onTerms={(v) => update({ termsAccepted: v })}
          />
        )}
        <FormAlert className="mt-5">{serverError}</FormAlert>
      </div>
    </AuthShell>
  );
}

/** The five applicant roles (board 03 «انتخاب نقش»). `blocked` = the signed-in user, whose current roles are disabled. */
export function RoleStep({ value, blocked, onChange }: { value: ApplicantRole; blocked?: Me; onChange: (r: ApplicantRole) => void }) {
  const status = new Map((blocked?.roles ?? []).map((r) => [r.role, r.status]));
  const isBlocked = blocked ? blockedRoles(blocked) : new Set<ApplicantRole>();
  return (
    <div>
      <h2 className="text-[22px] font-extrabold text-ink">با چه نقشی وارد می‌شوید؟</h2>
      <p className="mt-2 text-sm leading-7 text-ink-2">بعداً می‌توانید نقش دیگری هم به حساب خود اضافه کنید.</p>
      <div role="radiogroup" aria-label="نقش" className="mt-5 space-y-3">
        {ROLE_ORDER.map((r) => {
          const info = ROLE_INFO[r];
          const on = value === r;
          const dis = isBlocked.has(r);
          const st = status.get(r) as keyof typeof BLOCK_LABEL | undefined;
          return (
            <label
              key={r}
              className={cn(
                'flex items-center gap-3 rounded-card border p-4 transition-colors',
                on && !dis ? 'border-primary bg-primary-50 ring-3 ring-primary/10' : 'border-line bg-white',
                dis ? 'cursor-not-allowed opacity-60' : 'cursor-pointer hover:border-primary/40',
              )}
            >
              <input type="radio" name="role" className="peer sr-only" checked={on} disabled={dis} onChange={() => onChange(r)} />
              <span
                aria-hidden="true"
                className={cn(
                  'grid size-11 shrink-0 place-items-center rounded-control',
                  on && !dis ? 'bg-primary text-white' : 'bg-surface text-ink-2',
                )}
              >
                <info.icon className="size-5" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block font-bold text-ink">{info.title}</span>
                <span className="mt-0.5 block text-[13px] text-ink-2">{info.desc}</span>
              </span>
              {dis && st && BLOCK_LABEL[st] ? (
                <span className="shrink-0 rounded-pill bg-surface px-2.5 py-1 text-xs font-bold text-ink-2">{BLOCK_LABEL[st]}</span>
              ) : (
                <span
                  aria-hidden="true"
                  className={cn(
                    'grid size-5 shrink-0 place-items-center rounded-full border-2 peer-focus-visible:ring-3 peer-focus-visible:ring-primary/30',
                    on ? 'border-primary' : 'border-line',
                  )}
                >
                  {on && <span className="size-2.5 rounded-full bg-primary" />}
                </span>
              )}
            </label>
          );
        })}
      </div>
    </div>
  );
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-4 border-b border-line py-3 last:border-0">
      <dt className="shrink-0 text-[13px] text-ink-2">{label}</dt>
      <dd className="text-end text-sm font-bold text-ink">{children}</dd>
    </div>
  );
}

function ReviewSection({ id, title, onEdit, children }: { id: string; title: string; onEdit: () => void; children: ReactNode }) {
  return (
    <section aria-labelledby={id} className="rounded-card border border-line bg-white px-4 pt-3 pb-1">
      <div className="flex items-center justify-between">
        <h3 id={id} className="text-sm font-bold text-primary">
          {title}
        </h3>
        <button type="button" onClick={onEdit} className="text-sm font-bold text-primary hover:underline">
          ویرایش
        </button>
      </div>
      <dl className="mt-1">{children}</dl>
    </section>
  );
}

function ReviewStep({
  draft,
  error,
  onEdit,
  onTerms,
}: {
  draft: Draft;
  error?: string;
  onEdit: (s: StepKey) => void;
  onTerms: (v: boolean) => void;
}) {
  const provinces = useProvinces();
  const cities = useCities(draft.provinceId || undefined);
  const disciplines = useDisciplines();
  const sportName = (id: string) => nameOf([...(disciplines.data ?? []), ...(draft.customDisciplines ?? [])], id);
  const fields = new Set(infoFieldsOf(draft.role, draft));
  const docsStep: StepKey = draft.role === 'student' ? 'info' : 'docs';
  const docs = DOCS[draft.role];

  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-[22px] font-extrabold text-ink">اطلاعات را یک بار مرور کنید</h2>
        <p className="mt-2 text-sm text-ink-2">بعد از ارسال، تا زمان بررسی امکان ویرایش نیست.</p>
      </div>

      <ReviewSection id="review-personal" title="اطلاعات فردی" onEdit={() => onEdit('info')}>
        <Row label="نام">{`${draft.firstName} ${draft.lastName}`.trim()}</Row>
        <Row label={FIELD_LABEL.nationalId}>{faNum(draft.nationalId)}</Row>
        {fields.has('birthDate') && <Row label={FIELD_LABEL.birthDate}>{draft.birthDate && faNum(formatJalali(draft.birthDate))}</Row>}
        {fields.has('guardianMobile') && <Row label={FIELD_LABEL.guardianMobile}>{faNum(draft.guardianMobile)}</Row>}
        {fields.has('relation') && draft.relation && <Row label={FIELD_LABEL.relation}>{RELATION_LABEL[draft.relation]}</Row>}
        {fields.has('studentName') && <Row label="فرزند">{draft.studentName}</Row>}
        {fields.has('disciplineId') && <Row label="رشته">{sportName(draft.disciplineId)}</Row>}
        {fields.has('organizationName') && <Row label={FIELD_LABEL.organizationName}>{draft.organizationName}</Row>}
        {fields.has('position') && <Row label={FIELD_LABEL.position}>{draft.position}</Row>}
        {fields.has('storeName') && <Row label={FIELD_LABEL.storeName}>{draft.storeName}</Row>}
        {fields.has('storeDescription') && draft.storeDescription && <Row label={FIELD_LABEL.storeDescription}>{draft.storeDescription}</Row>}
        {fields.has('disciplines') && <Row label="رشته">{draft.disciplines.map((d) => sportName(d) || d).join('، ')}</Row>}
        {fields.has('provinceId') && (
          <Row label="محل">{[nameOf(provinces.data, draft.provinceId), nameOf(cities.data, draft.cityId)].filter(Boolean).join('، ')}</Row>
        )}
      </ReviewSection>

      {draft.role === 'student' && (
        <ReviewSection id="review-coach" title="مربی" onEdit={() => onEdit('coach')}>
          <Row label="مربی">{draft.coach ? `${draft.coach.name} · کد ${faNum(draft.coach.code)}` : `کد مربی ${faNum(draft.coachCode)}`}</Row>
        </ReviewSection>
      )}

      <ReviewSection id="review-docs" title="مدارک" onEdit={() => onEdit(docsStep)}>
        {docs.map((d) => (
          <Row key={d.field} label={d.title}>
            {draft[d.field] ? (
              <span className="inline-flex items-center gap-1 text-success">
                آماده <Check className="size-3.5" aria-hidden="true" />
              </span>
            ) : (
              <span className="font-normal text-ink-2">ارسال نشده</span>
            )}
          </Row>
        ))}
      </ReviewSection>

      <div className="flex items-start gap-3 pt-1">
        <Checkbox
          id="terms"
          checked={draft.termsAccepted}
          onCheckedChange={(v) => onTerms(v === true)}
          aria-invalid={error ? true : undefined}
          aria-required
          className="mt-1 size-5"
        />
        <label htmlFor="terms" className={cn('text-sm leading-7 text-ink', REQUIRED_LABEL)}>
          <Link to="/terms" target="_blank" className="font-bold text-primary">
            قوانین سایت
          </Link>{' '}
          و{' '}
          <Link to="/privacy" target="_blank" className="font-bold text-primary">
            حریم خصوصی
          </Link>{' '}
          سکو را خوانده‌ام و می‌پذیرم.
        </label>
      </div>
      {error && <p className="text-[13px] text-danger">{error}</p>}
    </div>
  );
}
