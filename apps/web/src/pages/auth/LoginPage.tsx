import { useState, type FormEvent } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { Logo } from '@/components/brand/Logo';
import { AuthShell } from '@/components/auth/AuthShell';
import { checkMobile, CodeInput, faClock, Field, FormAlert, MobileInput, OTP_RESEND_SECONDS, PasswordInput, useCountdown } from '@/components/auth/fields';
import { Button } from '@/components/ui/button';
import { api, ApiError, type Me } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { faNum } from '@/lib/format';
import { homePathFor, ROLE_BASE, safeNext } from '@/lib/nav';
import { ROLE_INFO } from '@/lib/registration';
import { toast } from 'sonner';
import type { ApplicantRole } from '@seko/shared';
import { lastLoginRole, LoginRolePicker, rememberLoginRole } from './LoginRolePicker';

const errText = (e: unknown) => (e instanceof ApiError ? e.message : 'خطای غیرمنتظره‌ای رخ داد. دوباره تلاش کنید.');

/** Navy welcome card (board 03 «ورود»). */
function WelcomeHero() {
  return (
    <div className="relative mt-2 overflow-hidden rounded-card bg-navy px-6 pt-6 pb-16 text-white">
      <Logo variant="onDark" size="md" />
      <h1 className="mt-10 text-2xl font-extrabold">خوش برگشتید</h1>
      <p className="mt-2 text-sm text-white/75">پیشرفت امروزتان منتظر است.</p>
      <svg aria-hidden="true" viewBox="0 0 400 120" className="absolute inset-x-0 -bottom-16 w-full">
        <path d="M40 120 A160 110 0 0 1 360 120" fill="none" stroke="rgba(255,255,255,0.08)" strokeWidth="28" strokeLinecap="round" />
        <path d="M40 120 A160 110 0 0 1 250 14" fill="none" stroke="var(--color-primary)" strokeWidth="28" strokeLinecap="round" />
      </svg>
    </div>
  );
}

export function LoginPage() {
  const auth = useAuth();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const [mode, setMode] = useState<'password' | 'otp'>('password');
  const [mobileText, setMobileText] = useState('');
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [codeSentTo, setCodeSentTo] = useState<string | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [serverError, setServerError] = useState('');
  const [busy, setBusy] = useState(false);
  const countdown = useCountdown();
  const [role, setRole] = useState<ApplicantRole>(lastLoginRole);

  /** After sign-in: enter as the chosen role when the account has it; otherwise explain and go to the usual home. */
  async function done(user: Me) {
    rememberLoginRole(role);
    const next = safeNext(params.get('next'));
    const go = (path: string) => navigate(next ?? path, { replace: true });
    const title = ROLE_INFO[role].title;
    const entry = user.roles.find((r) => r.role === role);
    if (entry?.status === 'approved') {
      // Best effort: the role's pages work either way, so a failed switch must not block signing in.
      if (user.activeRole !== role) await auth.setActiveRole(role).catch(() => undefined);
      return go(ROLE_BASE[role]);
    }
    if (entry && entry.status !== 'rejected') {
      toast(`درخواست نقش ${title} هنوز در حال بررسی است.`);
      return go('/register/status');
    }
    const admin = user.roles.some((r) => r.role === 'super_admin' && r.status === 'approved');
    if (!admin) {
      toast(`حساب شما نقش ${title} ندارد.`, {
        description: 'می‌توانید درخواست این نقش را ثبت کنید.',
        action: { label: 'درخواست نقش', onClick: () => navigate(`/register?role=${role}`) },
      });
    }
    return go(homePathFor(user));
  }

  function switchMode(m: 'password' | 'otp') {
    setMode(m);
    setErrors({});
    setServerError('');
    setCode('');
    setCodeSentTo(null);
  }

  async function run(fn: () => Promise<void>) {
    setServerError('');
    setBusy(true);
    try {
      await fn();
    } catch (e) {
      setServerError(errText(e));
    } finally {
      setBusy(false);
    }
  }

  async function sendCode(mobile: string) {
    await api('/auth/otp/request', { method: 'POST', body: { mobile, purpose: 'login' } });
    setCodeSentTo(mobile);
    setCode('');
    countdown.start(OTP_RESEND_SECONDS);
  }

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    const { mobile, error } = checkMobile(mobileText);
    const errs: Record<string, string> = {};
    if (error) errs.mobile = error;
    if (mode === 'password') {
      if (!password) errs.password = 'رمز عبور را وارد کنید.';
      setErrors(errs);
      if (Object.keys(errs).length) return;
      void run(async () => void (await done(await auth.login(mobile!, password))));
      return;
    }
    if (!codeSentTo) {
      setErrors(errs);
      if (!error) void run(() => sendCode(mobile!));
      return;
    }
    if (code.length !== 6) {
      setErrors({ code: 'کد ۶ رقمی را کامل وارد کنید.' });
      return;
    }
    setErrors({});
    void run(async () => void (await done(await auth.loginWithOtp(codeSentTo, code))));
  }

  const otpWaiting = mode === 'otp' && !!codeSentTo;

  return (
    <AuthShell>
      <WelcomeHero />
      <form noValidate onSubmit={onSubmit} className="mt-6 space-y-4">
        <LoginRolePicker value={role} onChange={setRole} />
        <Field label="شمارهٔ موبایل" error={errors.mobile}>
          {(p) => (
            <MobileInput
              {...p}
              value={mobileText}
              disabled={otpWaiting}
              onChange={(e) => setMobileText(e.target.value)}
            />
          )}
        </Field>

        {mode === 'password' ? (
          <>
            <Field label="رمز عبور" error={errors.password}>
              {(p) => <PasswordInput {...p} autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />}
            </Field>
            <div className="flex justify-end">
              <button type="button" onClick={() => switchMode('otp')} className="text-sm font-bold text-primary hover:underline">
                رمز را فراموش کرده‌ام
              </button>
            </div>
          </>
        ) : (
          otpWaiting && (
            <>
              <p className="text-sm text-ink-2">
                کد ۶ رقمی به <span dir="ltr">{faNum(codeSentTo)}</span> پیامک شد.{' '}
                <button type="button" className="font-bold text-primary" onClick={() => switchMode('otp')}>
                  تغییر شماره
                </button>
              </p>
              <Field label="کد تأیید" error={errors.code}>
                {(p) => <CodeInput {...p} value={code} onChange={setCode} autoFocus />}
              </Field>
              <button
                type="button"
                disabled={countdown.left > 0 || busy}
                onClick={() => void run(() => sendCode(codeSentTo))}
                className="text-sm font-bold text-primary disabled:font-normal disabled:text-ink-2"
              >
                {countdown.left > 0 ? `ارسال دوباره تا ${faClock(countdown.left)}` : 'ارسال دوباره کد'}
              </button>
            </>
          )
        )}

        <FormAlert>{serverError}</FormAlert>

        <div className="space-y-3 pt-2">
          <Button type="submit" className="w-full" disabled={busy}>
            {mode === 'otp' && !otpWaiting ? 'ارسال کد' : 'ورود'}
          </Button>
          <Button type="button" variant="outline" className="w-full" onClick={() => switchMode(mode === 'password' ? 'otp' : 'password')}>
            {mode === 'password' ? 'ورود با رمز یکبار مصرف' : 'ورود با رمز عبور'}
          </Button>
        </div>
        <p className="pt-2 text-center text-sm text-ink-2">
          حساب ندارید؟{' '}
          <Link to="/register" className="font-bold text-primary">
            ثبت‌نام کنید
          </Link>
        </p>
      </form>
    </AuthShell>
  );
}
