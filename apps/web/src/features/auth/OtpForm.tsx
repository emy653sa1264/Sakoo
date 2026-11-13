import { useRef, useState, type FormEvent } from 'react';
import { z } from 'zod';
import { AUTH_PATHS, ApiError, isValidIranMobile, normalizeDigits, toPersianDigits } from '@sakko/web-common';
import { apiClient } from '@/api/client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { FOCUS_RING } from '@/lib/ui';
import { cn } from '@/lib/utils';
import { Field, ServerError } from './fields';
import { useAuth } from './useAuth';
import { formatRemaining, throttleSeconds, toShownError, useCountdown, type ShownError } from './useLogin';

export const MSG_MOBILE_INVALID = 'شمارهٔ موبایل معتبر نیست';
export const MSG_CODE_INVALID = 'کد تأیید باید ۶ رقم باشد';
/** The same text for every well-formed mobile: the screen must not reveal whether an account exists. */
export const MSG_OTP_NEUTRAL = 'اگر این شماره ثبت شده باشد، کد ارسال می‌شود';

const OtpRequested = z.object({ expiresInSeconds: z.number().positive(), resendAfterSeconds: z.number().nonnegative() });
const CODE_LENGTH = 6;
const cleanCode = (v: string) => normalizeDigits(v).replace(/\D/g, '').slice(0, CODE_LENGTH);

/** Mobile -> SMS code. Two steps in one component so the resend countdown and the entered mobile survive the step change. */
export function OtpForm() {
  const { loginWithOtp } = useAuth();
  const [step, setStep] = useState<'mobile' | 'code'>('mobile');
  const [mobile, setMobile] = useState('');
  const [code, setCode] = useState('');
  const [fieldError, setFieldError] = useState<string | undefined>();
  const [serverError, setServerError] = useState<ShownError | null>(null);
  const [expiresIn, setExpiresIn] = useState(0);
  const [pending, setPending] = useState(false);
  const [dailyLimit, setDailyLimit] = useState(false); // OTP_DAILY_LIMIT: no further code can be sent to this number today
  const busy = useRef(false);
  const resend = useCountdown(); // resend cooldown (resendAfterSeconds / OTP_TOO_SOON)
  const lock = useCountdown(); // throttle on the current action (request limits at step 1, OTP_LOCKED at step 2)

  /** Runs one network action at a time; `body` throws on failure. */
  async function guarded(body: () => Promise<void>, onFail: (err: unknown) => void) {
    if (busy.current) return;
    busy.current = true;
    setPending(true);
    setServerError(null);
    try {
      await body();
    } catch (err) {
      onFail(err);
    } finally {
      busy.current = false;
      setPending(false);
    }
  }

  const requestCode = (fromResend: boolean) =>
    guarded(
      async () => {
        const res = await apiClient.request('POST', AUTH_PATHS.otpRequest, { mobile: normalizeDigits(mobile), purpose: 'login' });
        const parsed = OtpRequested.safeParse(res);
        if (!parsed.success) throw new Error('unexpected otp response');
        setExpiresIn(parsed.data.expiresInSeconds);
        resend.start(parsed.data.resendAfterSeconds);
        if (!fromResend) lock.clear(); // a successful resend must not erase an OTP_LOCKED countdown
        setDailyLimit(false);
        setCode('');
        setStep('code');
      },
      (err) => {
        setServerError(toShownError(err));
        if (err instanceof ApiError && err.code === 'OTP_DAILY_LIMIT') setDailyLimit(true);
        const wait = throttleSeconds(err);
        if (wait > 0) (fromResend ? resend : lock).start(wait);
      },
    );

  const onMobileSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (busy.current || lock.remaining > 0) return;
    if (!isValidIranMobile(mobile)) {
      setFieldError(MSG_MOBILE_INVALID);
      document.getElementById('otp-mobile')?.focus();
      return;
    }
    setFieldError(undefined);
    void requestCode(false);
  };

  const onCodeSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (busy.current || lock.remaining > 0) return;
    if (code.length !== CODE_LENGTH) {
      setFieldError(MSG_CODE_INVALID);
      document.getElementById('otp-code')?.focus();
      return;
    }
    setFieldError(undefined);
    void guarded(
      async () => {
        await loginWithOtp(mobile, code); // success: AuthProvider holds the user and LoginPage redirects
      },
      (err) => {
        setServerError(toShownError(err));
        setCode('');
        const wait = throttleSeconds(err);
        if (wait > 0) lock.start(wait);
      },
    );
  };

  const changeMobile = () => {
    setStep('mobile');
    setCode('');
    setFieldError(undefined);
    setServerError(null);
    lock.clear();
    resend.clear();
    setDailyLimit(false);
  };

  if (step === 'mobile') {
    return (
      <form method="post" onSubmit={onMobileSubmit} noValidate className="flex flex-col gap-4">
        <Field id="otp-mobile" label="شمارهٔ موبایل" error={fieldError}>
          <Input
            id="otp-mobile"
            name="mobile"
            dir="ltr"
            type="tel"
            inputMode="numeric"
            autoComplete="tel"
            placeholder="09123456789"
            value={mobile}
            onChange={(e) => setMobile(normalizeDigits(e.target.value))}
            aria-invalid={!!fieldError}
            aria-describedby={fieldError ? 'otp-mobile-error' : undefined}
          />
        </Field>
        <ServerError error={serverError} remaining={lock.remaining} />
        <Button type="submit" disabled={pending || lock.remaining > 0}>
          {pending ? 'در حال ارسال…' : 'ارسال کد'}
        </Button>
      </form>
    );
  }

  const resendWait = resend.remaining;
  return (
    <div className="flex flex-col gap-4">
      <form method="post" onSubmit={onCodeSubmit} noValidate className="flex flex-col gap-4">
        <p className="text-sm text-foreground-secondary">
          {MSG_OTP_NEUTRAL}. کد حدود {toPersianDigits(String(Math.max(1, Math.round(expiresIn / 60))))} دقیقه معتبر است.
        </p>
        <p className="text-sm">
          شمارهٔ وارد شده: <bdi dir="ltr">{toPersianDigits(normalizeDigits(mobile))}</bdi>
        </p>
        <Field id="otp-code" label="کد تأیید" error={fieldError}>
          <Input
            id="otp-code"
            name="code"
            dir="ltr"
            inputMode="numeric"
            autoComplete="one-time-code"
            maxLength={CODE_LENGTH * 4}
            value={code}
            onChange={(e) => setCode(cleanCode(e.target.value))}
            aria-invalid={!!fieldError}
            aria-describedby={fieldError ? 'otp-code-error' : undefined}
          />
        </Field>
        <ServerError error={serverError} remaining={lock.remaining || resendWait} />
        <Button type="submit" disabled={pending || lock.remaining > 0}>
          {pending ? 'در حال بررسی…' : 'ورود'}
        </Button>
      </form>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <button
          type="button"
          disabled={pending || resendWait > 0 || lock.remaining > 0 || dailyLimit}
          onClick={() => void requestCode(true)}
          className={cn('min-h-11 rounded-md border border-input-border bg-surface px-3 text-sm text-foreground disabled:opacity-50', FOCUS_RING)}
        >
          {resendWait > 0 ? (
            <>
              ارسال دوبارهٔ کد (<bdi dir="ltr">{formatRemaining(resendWait)}</bdi>)
            </>
          ) : (
            'ارسال دوبارهٔ کد'
          )}
        </button>
        <button type="button" onClick={changeMobile} className={cn('min-h-11 text-sm font-medium text-primary underline', FOCUS_RING)}>
          تغییر شماره
        </button>
      </div>
    </div>
  );
}
