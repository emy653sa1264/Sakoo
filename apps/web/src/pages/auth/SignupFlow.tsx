import { passwordSchema, type ApplicantRole } from '@seko/shared';
import { ROLE_INFO } from '@/lib/registration';
import { useState, type FormEvent } from 'react';
import { Link } from 'react-router';
import { AuthShell } from '@/components/auth/AuthShell';
import { checkMobile, CodeInput, faClock, Field, FormAlert, MobileInput, OTP_RESEND_SECONDS, PasswordInput, useCountdown } from '@/components/auth/fields';
import { Stepper } from '@/components/common/Stepper';
import { Button } from '@/components/ui/button';
import { api, ApiError, type AuthResponse } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { faNum } from '@/lib/format';

const STEPS = ['موبایل', 'تأیید شماره', 'رمز'];

/**
 * Account creation for anonymous visitors on /register: mobile → OTP → password (board 03 «ورود» path).
 * `role` is the role picked first; «بازگشت» on the first step returns to the role picker.
 */
export function SignupFlow({ role, onChangeRole }: { role?: ApplicantRole; onChangeRole?: () => void } = {}) {
  const { acceptSession } = useAuth();
  const [step, setStep] = useState(0);
  const [mobileText, setMobileText] = useState('');
  const [mobile, setMobile] = useState('');
  const [code, setCode] = useState('');
  const [signupToken, setSignupToken] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [serverError, setServerError] = useState<{ message: string; code: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const countdown = useCountdown();

  async function run(fn: () => Promise<void>) {
    setServerError(null);
    setBusy(true);
    try {
      await fn();
    } catch (e) {
      setServerError(
        e instanceof ApiError ? { message: e.message, code: e.code } : { message: 'خطای غیرمنتظره‌ای رخ داد. دوباره تلاش کنید.', code: '' },
      );
    } finally {
      setBusy(false);
    }
  }

  async function sendCode(m: string) {
    await api('/auth/otp/request', { method: 'POST', body: { mobile: m, purpose: 'signup' } });
    setMobile(m);
    setCode('');
    setStep(1);
    countdown.start(OTP_RESEND_SECONDS);
  }

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (step === 0) {
      const r = checkMobile(mobileText);
      setErrors(r.error ? { mobile: r.error } : {});
      if (r.mobile) void run(() => sendCode(r.mobile!));
    } else if (step === 1) {
      if (code.length !== 6) return setErrors({ code: 'کد ۶ رقمی را کامل وارد کنید.' });
      setErrors({});
      void run(async () => {
        const res = await api<{ signupToken: string }>('/auth/otp/verify', { method: 'POST', body: { mobile, purpose: 'signup', code } });
        setSignupToken(res.signupToken);
        setStep(2);
      });
    } else {
      const errs: Record<string, string> = {};
      const p = passwordSchema.safeParse(password);
      if (!p.success) errs.password = p.error.issues[0]?.message ?? 'رمز عبور معتبر نیست.';
      if (confirm !== password) errs.confirm = 'تکرار رمز عبور یکسان نیست.';
      setErrors(errs);
      if (Object.keys(errs).length) return;
      void run(async () => {
        acceptSession(await api<AuthResponse>('/auth/register', { method: 'POST', body: { signupToken, password } }));
      });
    }
  }

  const back = step > 0 ? () => (setStep((s) => s - 1), setErrors({}), setServerError(null)) : onChangeRole;
  const cta = ['دریافت کد تأیید', 'تأیید شماره', 'ساخت حساب'][step];

  return (
    <AuthShell
      title={role ? `ساخت حساب ${ROLE_INFO[role].title}` : 'ساخت حساب'}
      onBack={back}
      actions={
        <Button type="submit" form="signup-form" className="w-full" disabled={busy}>
          {cta}
        </Button>
      }
    >
      <Stepper steps={STEPS} current={step} variant="bar" doneTone="primary" className="mt-1" />
      <form id="signup-form" noValidate onSubmit={onSubmit} className="mt-6 space-y-5">
        {step === 0 && (
          <>
            <div>
              <h2 className="text-[22px] font-extrabold text-ink">به سِکو خوش آمدید</h2>
              <p className="mt-2 text-sm leading-7 text-ink-2">برای ساخت حساب، شمارهٔ موبایلتان را وارد کنید. کد تأیید پیامک می‌شود.</p>
            </div>
            <Field label="شمارهٔ موبایل" error={errors.mobile}>
              {(p) => <MobileInput {...p} value={mobileText} onChange={(e) => setMobileText(e.target.value)} autoFocus />}
            </Field>
          </>
        )}
        {step === 1 && (
          <>
            <div>
              <h2 className="text-[22px] font-extrabold text-ink">کد تأیید را وارد کنید</h2>
              <p className="mt-2 text-sm leading-7 text-ink-2">
                کد ۶ رقمی به <span dir="ltr">{faNum(mobile)}</span> پیامک شد.
              </p>
            </div>
            <Field label="کد تأیید" error={errors.code}>
              {(p) => <CodeInput {...p} value={code} onChange={setCode} autoFocus />}
            </Field>
            <button
              type="button"
              disabled={countdown.left > 0 || busy}
              onClick={() => void run(() => sendCode(mobile))}
              className="text-sm font-bold text-primary disabled:font-normal disabled:text-ink-2"
            >
              {countdown.left > 0 ? `ارسال دوباره تا ${faClock(countdown.left)}` : 'ارسال دوباره کد'}
            </button>
          </>
        )}
        {step === 2 && (
          <>
            <div>
              <h2 className="text-[22px] font-extrabold text-ink">یک رمز عبور بسازید</h2>
              <p className="mt-2 text-sm leading-7 text-ink-2">با این رمز و شمارهٔ موبایلتان وارد می‌شوید.</p>
            </div>
            <Field label="رمز عبور" error={errors.password} hint="حداقل ۸ کاراکتر">
              {(p) => <PasswordInput {...p} autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} />}
            </Field>
            <Field label="تکرار رمز عبور" error={errors.confirm}>
              {(p) => <PasswordInput {...p} autoComplete="new-password" value={confirm} onChange={(e) => setConfirm(e.target.value)} />}
            </Field>
          </>
        )}

        {serverError && (
          <FormAlert>
            {serverError.message}
            {serverError.code === 'MOBILE_TAKEN' && (
              <>
                {' '}
                <Link to="/login?next=%2Fregister" className="font-bold underline">
                  ورود به حساب
                </Link>
              </>
            )}
          </FormAlert>
        )}

        {step === 0 && (
          <p className="text-center text-sm text-ink-2">
            حساب دارید؟{' '}
            <Link to="/login?next=%2Fregister" className="font-bold text-primary">
              وارد شوید
            </Link>
          </p>
        )}
      </form>
    </AuthShell>
  );
}
