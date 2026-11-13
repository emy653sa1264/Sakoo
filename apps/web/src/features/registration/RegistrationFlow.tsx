import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';
import { ApiError, MSG_OFFLINE, fromJalali, normalizeDigits, toPersianDigits } from '@sakko/web-common';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader } from '@/components/ui/card';
import { ServerError } from '@/features/auth/fields';
import type { ShownError } from '@/features/auth/useLogin';
import { FOCUS_RING } from '@/lib/ui';
import { cn } from '@/lib/utils';
import {
  MSG_SESSION_EXPIRED, describeError, isSessionExpired, missingDocuments, startRegistration, submitRegistration, validationFields,
} from './api';
import { CommonFieldsStep } from './CommonFieldsStep';
import { DocumentsStep, useDocumentLimits, useDocuments } from './DocumentsStep';
import { clearDraft, emptyDraft, loadDraft, saveDraft, type Draft } from './draft';
import {
  COMMON_ORDER, ROLE_INFO, fieldId, firstError, todayIso, validateCommon,
  type CommonField, type CommonValues, type Errors, type Role,
} from './model';
import { OtpStep } from './OtpStep';
import { RolePicker } from './RolePicker';
import { ROLE_COMPONENTS, ROLE_SPECS } from './roles';
import { buildRoleFields, validateSpec } from './roles/shared';
import { SubmitStep } from './SubmitStep';
import { TermsStep } from './TermsStep';

const STEPS = ['نقش', 'اطلاعات پایه', 'اطلاعات تکمیلی', 'مدارک', 'تأیید موبایل', 'قوانین'] as const;
const MSG_NATIONAL_ID_TAKEN = 'این کد ملی قبلاً ثبت شده است';
const MSG_MOBILE_TAKEN = 'این شمارهٔ موبایل قبلاً ثبت شده است';
const MSG_ACCEPT_REQUIRED = 'برای ادامه باید قوانین را بپذیرید';
const MSG_FIELD_INVALID = 'مقدار این فیلد معتبر نیست';
const MAX_TIMEOUT = 2 ** 31 - 1;

const isOffline = () => typeof navigator !== 'undefined' && navigator.onLine === false;
const COMMON_NAMES = new Set<string>(COMMON_ORDER);

export default function RegistrationFlow() {
  const [draft, setDraft] = useState<Draft>(() => loadDraft() ?? emptyDraft());
  // Secrets live in component state only; they are never written to the draft.
  const [password, setPassword] = useState('');
  const [passwordConfirm, setPasswordConfirm] = useState('');
  const [acceptStart, setAcceptStart] = useState(false);
  const [commonErrors, setCommonErrors] = useState<Errors<CommonField>>({});
  const [roleErrors, setRoleErrors] = useState<Errors>({});
  const [acceptError, setAcceptError] = useState<string | undefined>();
  const [flowError, setFlowError] = useState<ShownError | null>(null);
  const [expiredNotice, setExpiredNotice] = useState(false);
  const [confirmBack, setConfirmBack] = useState(false);
  const [pending, setPending] = useState(false);
  const [serverMissing, setServerMissing] = useState<string[]>([]);
  const [otpError, setOtpError] = useState<string | null>(null);
  const [done, setDone] = useState<'pending_review' | 'approved' | null>(null);
  const busy = useRef(false); // synchronous guard: state updates are too late for a double click
  const heading = useRef<HTMLHeadingElement>(null);
  const focusAfter = useRef<string | null>(null);
  const firstRender = useRef(true);

  const { step, role, token } = draft;
  const patchDraft = useCallback((p: Partial<Draft>) => setDraft((d) => ({ ...d, ...p })), []);
  const goTo = useCallback((s: number) => {
    setFlowError(null);
    setConfirmBack(false);
    setDraft((d) => ({ ...d, step: s }));
  }, []);

  /** 401 on a registration-token route: nothing sensitive survives, the flow restarts at step 0. */
  const expire = useCallback(() => {
    clearDraft();
    setDraft(emptyDraft());
    setPassword('');
    setPasswordConfirm('');
    setAcceptStart(false);
    setCommonErrors({});
    setRoleErrors({});
    setFlowError(null);
    setServerMissing([]);
    setOtpError(null);
    setDone(null);
    setConfirmBack(false);
    setExpiredNotice(true);
  }, []);

  const limits = useDocumentLimits();
  const docs = useDocuments({ token, role, limits, onExpired: expire });

  // Persist the draft (never the password/code/file bytes); a finished or restarted flow stores nothing.
  useEffect(() => {
    if (!done) saveDraft(draft);
  }, [draft, done]);

  // The token has a lifetime: when it ends mid-flow the session is over.
  useEffect(() => {
    if (!token || draft.tokenExpiresAt === null || done) return;
    const wait = draft.tokenExpiresAt - Date.now();
    if (wait <= 0) return expire();
    const id = setTimeout(expire, Math.min(wait, MAX_TIMEOUT));
    return () => clearTimeout(id);
  }, [token, draft.tokenExpiresAt, expire, done]);

  // Focus management: a step change moves focus to the new step's heading (or to a field queued by a failed server call).
  useEffect(() => {
    if (firstRender.current) {
      firstRender.current = false;
      return;
    }
    if (focusAfter.current) {
      const id = focusAfter.current;
      focusAfter.current = null;
      document.getElementById(id)?.focus();
      return;
    }
    heading.current?.focus();
  }, [step, done, expiredNotice]);

  // ---- step handlers --------------------------------------------------------------------------

  const chooseRole = (r: Role) => {
    setExpiredNotice(false);
    setDraft((d) => ({ ...d, role: r, step: 1, roleFields: d.role === r ? d.roleFields : {} }));
  };

  const discardRole = () => {
    setDraft((d) => ({ ...d, role: null, step: 0, roleFields: {} }));
    setRoleErrors({});
    setAcceptStart(false);
    setConfirmBack(false);
  };

  const nextFromCommon = () => {
    const errs = validateCommon(draft.common, password, passwordConfirm, todayIso());
    setCommonErrors(errs);
    const first = firstError(errs, COMMON_ORDER);
    if (first) return document.getElementById(fieldId(first))?.focus();
    goTo(2);
  };

  const applyServerFields = (fields: string[]): boolean => {
    const known = fields.length > 0;
    const common: Errors<CommonField> = {};
    const roleErr: Errors = {};
    let firstId: string | null = null;
    let goStep = 2;
    for (const raw of fields) {
      const name = raw.replace(/^roleFields\./, '');
      if (COMMON_NAMES.has(raw) || (COMMON_NAMES.has(name) && !raw.startsWith('roleFields.'))) {
        common[name as CommonField] = MSG_FIELD_INVALID;
        firstId ??= fieldId(name);
        goStep = 1;
      } else {
        roleErr[name] = MSG_FIELD_INVALID;
        firstId ??= fieldId(`rf-${name}`);
        if (goStep !== 1) goStep = 2;
      }
    }
    if (!known) return false;
    setCommonErrors((e) => ({ ...e, ...common }));
    setRoleErrors((e) => ({ ...e, ...roleErr }));
    const target = Object.keys(common).length > 0 ? 1 : goStep;
    if (target === step) document.getElementById(firstId ?? '')?.focus();
    else {
      focusAfter.current = firstId;
      goTo(target);
    }
    return true;
  };

  const startAccount = async () => {
    if (busy.current || !role) return;
    // Everything is re-validated here: a reload drops the password, a draft may be stale.
    const common = validateCommon(draft.common, password, passwordConfirm, todayIso());
    const firstCommon = firstError(common, COMMON_ORDER);
    if (firstCommon) {
      setCommonErrors(common);
      focusAfter.current = fieldId(firstCommon);
      return goTo(1);
    }
    const spec = ROLE_SPECS[role];
    const errs = validateSpec(spec, draft.roleFields);
    setRoleErrors(errs);
    const firstRole = spec.fields.find((f) => errs[f.name]);
    if (firstRole) return document.getElementById(fieldId(`rf-${firstRole.name}`))?.focus();
    if (!acceptStart) {
      setAcceptError(MSG_ACCEPT_REQUIRED);
      return document.getElementById('reg-acceptStart')?.focus();
    }
    setAcceptError(undefined);
    if (isOffline()) return setFlowError({ message: MSG_OFFLINE });

    busy.current = true;
    setPending(true);
    setFlowError(null);
    try {
      const c = draft.common;
      const res = await startRegistration({
        role,
        firstName: c.firstName.trim(),
        lastName: c.lastName.trim(),
        nationalId: normalizeDigits(c.nationalId),
        birthDate: fromJalali(c.birthDate),
        gender: c.gender,
        mobile: normalizeDigits(c.mobile),
        password,
        passwordConfirm,
        provinceId: c.provinceId,
        cityId: c.cityId,
        sportId: c.sportId,
        acceptTerms: true,
        roleFields: buildRoleFields(spec, draft.roleFields),
      });
      setPassword('');
      setPasswordConfirm('');
      setDraft((d) => ({ ...d, token: res.registrationToken, tokenExpiresAt: Date.now() + res.expiresInSeconds * 1000, step: 3 }));
    } catch (e) {
      if (e instanceof ApiError && e.status === 409 && e.code === 'NATIONAL_ID_TAKEN') {
        setCommonErrors({ nationalId: e.message || MSG_NATIONAL_ID_TAKEN });
        focusAfter.current = fieldId('nationalId');
        goTo(1);
      } else if (e instanceof ApiError && e.status === 409 && e.code === 'MOBILE_TAKEN') {
        setCommonErrors({ mobile: e.message || MSG_MOBILE_TAKEN });
        focusAfter.current = fieldId('mobile');
        goTo(1);
      } else if (!applyServerFields(validationFields(e))) {
        setFlowError({ message: describeError(e), code: e instanceof ApiError ? e.code : undefined });
      }
    } finally {
      busy.current = false;
      setPending(false);
    }
  };

  const submitAll = async () => {
    if (busy.current || !token || !role) return;
    if (docs.missing.length > 0) return;
    if (isOffline()) return setFlowError({ message: MSG_OFFLINE });
    busy.current = true;
    setPending(true);
    setFlowError(null);
    try {
      const status = await submitRegistration(token);
      clearDraft();
      setDone(status);
    } catch (e) {
      if (isSessionExpired(e)) expire();
      else if (e instanceof ApiError && e.code === 'DOCUMENTS_MISSING') {
        setServerMissing(missingDocuments(e));
        void docs.hydrate();
      } else if (e instanceof ApiError && e.code === 'MOBILE_NOT_VERIFIED') {
        patchDraft({ otpVerified: false });
        setOtpError(describeError(e));
        goTo(4);
      } else setFlowError({ message: describeError(e), code: e instanceof ApiError ? e.code : undefined });
    } finally {
      busy.current = false;
      setPending(false);
    }
  };

  // ---- render ---------------------------------------------------------------------------------

  const roleInfo = role ? ROLE_INFO[role] : null;
  const RoleFields = role ? ROLE_COMPONENTS[role] : null;
  const title = done ? 'پایان ثبت‌نام' : STEPS[step];
  const locked = !!token; // the account exists: earlier steps can no longer be edited

  return (
    <section className="mx-auto w-full max-w-xl">
      <Card>
        <CardHeader>
          <h1 className="text-2xl font-bold">ثبت‌نام در سکو</h1>
          {!done ? (
            <>
              <ol aria-label="مراحل ثبت‌نام" className="mt-2 flex flex-wrap gap-2 text-xs">
                {STEPS.map((label, i) => (
                  <li
                    key={label}
                    aria-current={i === step ? 'step' : undefined}
                    className={cn(
                      'rounded-full px-3 py-1',
                      i === step ? 'bg-primary text-primary-foreground' : i < step ? 'bg-primary-soft text-primary-soft-foreground' : 'bg-muted text-foreground-secondary',
                    )}
                  >
                    {toPersianDigits(String(i + 1))}. {label}
                  </li>
                ))}
              </ol>
              <p role="status" className="sr-only">
                مرحلهٔ {toPersianDigits(String(step + 1))} از {toPersianDigits(String(STEPS.length))}: {STEPS[step]}
              </p>
            </>
          ) : null}
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          {expiredNotice && step === 0 && !done ? (
            <p role="alert" className="rounded-md bg-warning-soft p-3 text-sm text-warning-soft-foreground">
              {MSG_SESSION_EXPIRED}. لطفاً ثبت‌نام را از ابتدا انجام دهید.
            </p>
          ) : null}
          {done && role ? (
            <SubmitStep ref={heading} role={role} status={done} />
          ) : (
            <>
              <h2 ref={heading} tabIndex={-1} className="text-lg font-bold">
                {title}
                {roleInfo && step > 0 ? <span className="text-sm font-normal text-foreground-secondary"> — {roleInfo.title}</span> : null}
              </h2>
              <ServerError error={flowError} remaining={0} />

              {step === 0 ? <RolePicker initial={role} onChoose={chooseRole} /> : null}

              {step === 1 && role ? (
                <>
                  <CommonFieldsStep
                    values={draft.common}
                    password={password}
                    passwordConfirm={passwordConfirm}
                    errors={commonErrors}
                    onChange={(p: Partial<CommonValues>) => patchDraft({ common: { ...draft.common, ...p } })}
                    onPassword={setPassword}
                    onPasswordConfirm={setPasswordConfirm}
                    onNext={nextFromCommon}
                  />
                  <BackToRole locked={locked} confirm={confirmBack} onAsk={() => setConfirmBack(true)} onCancel={() => setConfirmBack(false)} onConfirm={discardRole} />
                </>
              ) : null}

              {step === 2 && role && RoleFields ? (
                <>
                  <form
                    method="post"
                    noValidate
                    onSubmit={(e) => {
                      e.preventDefault();
                      void startAccount();
                    }}
                    className="flex flex-col gap-4"
                  >
                    <RoleFields
                      values={draft.roleFields}
                      errors={roleErrors}
                      onChange={(name, value) => patchDraft({ roleFields: { ...draft.roleFields, [name]: value } })}
                    />
                    <div className="flex flex-col gap-2">
                      <label className="flex min-h-11 items-start gap-3 text-sm">
                        <input
                          id="reg-acceptStart"
                          type="checkbox"
                          checked={acceptStart}
                          aria-invalid={!!acceptError}
                          aria-describedby={acceptError ? 'reg-acceptStart-error' : undefined}
                          onChange={(e) => {
                            setAcceptStart(e.target.checked);
                            setAcceptError(undefined);
                          }}
                          className={cn('mt-0.5 size-5 shrink-0', FOCUS_RING)}
                        />
                        <span>
                          <Link to="/terms" target="_blank" rel="noopener noreferrer" className={cn('font-medium text-primary underline', FOCUS_RING)}>
                            قوانین و شرایط استفاده
                          </Link>{' '}
                          از سامانه را می‌پذیرم (در برگهٔ جدید باز می‌شود).
                        </span>
                      </label>
                      {acceptError ? (
                        <p id="reg-acceptStart-error" role="alert" className="text-sm text-danger-soft-foreground">
                          {acceptError}
                        </p>
                      ) : null}
                    </div>
                    <Button type="submit" disabled={pending}>
                      {pending ? 'در حال ایجاد حساب…' : 'ایجاد حساب و ادامه به مدارک'}
                    </Button>
                  </form>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <button type="button" onClick={() => goTo(1)} className={cn('min-h-11 text-sm font-medium text-primary underline', FOCUS_RING)}>
                      مرحلهٔ قبل
                    </button>
                    <BackToRole locked={locked} confirm={confirmBack} onAsk={() => setConfirmBack(true)} onCancel={() => setConfirmBack(false)} onConfirm={discardRole} />
                  </div>
                </>
              ) : null}

              {step === 3 && role ? (
                <DocumentsStep role={role} docs={docs} limits={limits} serverMissing={serverMissing} onNext={() => goTo(draft.otpVerified ? 5 : 4)} />
              ) : null}

              {step === 4 && token ? (
                <>
                  <OtpStep
                    token={token}
                    mobile={draft.common.mobile}
                    initialError={otpError}
                    onVerified={() => {
                      setOtpError(null);
                      setDraft((d) => ({ ...d, otpVerified: true, step: 5 }));
                    }}
                    onExpired={expire}
                  />
                  <PrevButton onClick={() => goTo(3)} />
                </>
              ) : null}

              {step === 5 && token ? (
                <>
                  <TermsStep missing={[...new Set([...docs.missing, ...serverMissing])]} pending={pending} onSubmit={() => void submitAll()} onBackToDocs={() => goTo(3)} />
                  <PrevButton onClick={() => goTo(draft.otpVerified ? 3 : 4)} />
                </>
              ) : null}
            </>
          )}
        </CardContent>
      </Card>
    </section>
  );
}

function PrevButton({ onClick }: { onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className={cn('min-h-11 self-start text-sm font-medium text-primary underline', FOCUS_RING)}>
      مرحلهٔ قبل
    </button>
  );
}

/** The only way to change the role: an explicit back to step 0 that warns about discarded data. */
function BackToRole({ locked, confirm, onAsk, onCancel, onConfirm }: { locked: boolean; confirm: boolean; onAsk: () => void; onCancel: () => void; onConfirm: () => void }) {
  if (locked) return null;
  if (!confirm) {
    return (
      <button type="button" onClick={onAsk} className={cn('min-h-11 self-start text-sm font-medium text-primary underline', FOCUS_RING)}>
        بازگشت به انتخاب نقش
      </button>
    );
  }
  return (
    <div role="alertdialog" aria-label="تغییر نقش" className="flex flex-col gap-2 rounded-md border border-border bg-muted p-3 text-sm">
      <p>با بازگشت به انتخاب نقش، اطلاعات اختصاصی نقش فعلی حذف می‌شود. ادامه می‌دهید؟</p>
      <div className="flex gap-2">
        <Button type="button" size="sm" onClick={onConfirm}>
          بله، بازگردم
        </Button>
        <Button type="button" size="sm" variant="outline" onClick={onCancel}>
          انصراف
        </Button>
      </div>
    </div>
  );
}
