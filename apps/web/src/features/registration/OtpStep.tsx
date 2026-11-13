import { useRef, useState, type FormEvent } from 'react';
import { ApiError, MSG_OFFLINE, normalizeDigits, toPersianDigits } from '@sakko/web-common';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Field, ServerError } from '@/features/auth/fields';
import { formatRemaining, throttleSeconds, useCountdown, type ShownError } from '@/features/auth/useLogin';
import { FOCUS_RING } from '@/lib/ui';
import { cn } from '@/lib/utils';
import { describeError, isSessionExpired, resendRegistrationOtp, verifyRegistrationOtp } from './api';

const CODE_LENGTH = 6;
const cleanCode = (v: string) => normalizeDigits(v).replace(/\D/g, '').slice(0, CODE_LENGTH);
export const MSG_CODE_INVALID = 'کد تأیید باید ۶ رقم باشد';

/** Registration OTP: verify the code the account was created with, or ask for a new one. Same lock rules as login. */
export function OtpStep({
  token,
  mobile,
  initialError,
  onVerified,
  onExpired,
}: {
  token: string;
  mobile: string;
  initialError?: string | null;
  onVerified: () => void;
  onExpired: () => void;
}) {
  const [code, setCode] = useState('');
  const [fieldError, setFieldError] = useState<string | undefined>();
  const [serverError, setServerError] = useState<ShownError | null>(initialError ? { message: initialError } : null);
  const [pending, setPending] = useState(false);
  const [sentInfo, setSentInfo] = useState<string | null>(null);
  const [dailyLimit, setDailyLimit] = useState(false);
  const busy = useRef(false);
  const resend = useCountdown();
  const lock = useCountdown(); // OTP_LOCKED on verify

  async function guarded(body: () => Promise<void>, onFail: (e: unknown) => void) {
    if (busy.current) return;
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      setServerError({ message: MSG_OFFLINE });
      return;
    }
    busy.current = true;
    setPending(true);
    setServerError(null);
    try {
      await body();
    } catch (e) {
      if (isSessionExpired(e)) onExpired();
      else onFail(e);
    } finally {
      busy.current = false;
      setPending(false);
    }
  }

  const shown = (e: unknown): ShownError => ({ message: describeError(e), code: e instanceof ApiError ? e.code : undefined });

  const onVerify = (e: FormEvent) => {
    e.preventDefault();
    if (busy.current || lock.remaining > 0) return;
    if (code.length !== CODE_LENGTH) {
      setFieldError(MSG_CODE_INVALID);
      document.getElementById('reg-otp-code')?.focus();
      return;
    }
    setFieldError(undefined);
    void guarded(
      async () => {
        await verifyRegistrationOtp(token, code);
        onVerified();
      },
      (err) => {
        setServerError(shown(err));
        setCode('');
        const wait = throttleSeconds(err);
        if (wait > 0) lock.start(wait);
      },
    );
  };

  const onResend = () => {
    if (busy.current || resend.remaining > 0 || lock.remaining > 0 || dailyLimit) return;
    void guarded(
      async () => {
        const r = await resendRegistrationOtp(token);
        resend.start(r.resendAfterSeconds); // a successful resend never clears an OTP_LOCKED countdown
        setDailyLimit(false);
        setCode('');
        setSentInfo(`کد جدید ارسال شد؛ حدود ${toPersianDigits(String(Math.max(1, Math.round(r.expiresInSeconds / 60))))} دقیقه معتبر است.`);
      },
      (err) => {
        setServerError(shown(err));
        if (err instanceof ApiError && err.code === 'OTP_DAILY_LIMIT') setDailyLimit(true);
        const wait = throttleSeconds(err);
        if (wait > 0) resend.start(wait);
      },
    );
  };

  const resendWait = resend.remaining;
  return (
    <div className="flex flex-col gap-4">
      <form method="post" noValidate onSubmit={onVerify} className="flex flex-col gap-4">
        <p className="text-sm text-foreground-secondary">
          کد تأیید به شمارهٔ <bdi dir="ltr">{toPersianDigits(normalizeDigits(mobile))}</bdi> ارسال شده است.
        </p>
        <Field id="reg-otp-code" label="کد تأیید" error={fieldError}>
          <Input
            id="reg-otp-code"
            name="code"
            dir="ltr"
            inputMode="numeric"
            autoComplete="one-time-code"
            maxLength={CODE_LENGTH * 4}
            value={code}
            onChange={(e) => setCode(cleanCode(e.target.value))}
            aria-invalid={!!fieldError}
            aria-describedby={fieldError ? 'reg-otp-code-error' : undefined}
          />
        </Field>
        {sentInfo ? (
          <p role="status" className="text-sm text-foreground-secondary">
            {sentInfo}
          </p>
        ) : null}
        <ServerError error={serverError} remaining={lock.remaining || resendWait} />
        <Button type="submit" disabled={pending || lock.remaining > 0}>
          {pending ? 'در حال بررسی…' : 'تأیید شماره'}
        </Button>
      </form>
      <button
        type="button"
        disabled={pending || resendWait > 0 || lock.remaining > 0 || dailyLimit}
        onClick={onResend}
        className={cn('min-h-11 self-start rounded-md border border-input-border bg-surface px-3 text-sm text-foreground disabled:opacity-50', FOCUS_RING)}
      >
        {resendWait > 0 ? (
          <>
            ارسال دوبارهٔ کد (<bdi dir="ltr">{formatRemaining(resendWait)}</bdi>)
          </>
        ) : (
          'ارسال دوبارهٔ کد'
        )}
      </button>
    </div>
  );
}
