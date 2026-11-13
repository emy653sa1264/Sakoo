import { useRef, useState, type FormEvent } from 'react';
import { isValidIranianNationalId, normalizeDigits } from '@sakko/web-common';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { FOCUS_RING } from '@/lib/ui';
import { cn } from '@/lib/utils';
import { Field, ServerError } from './fields';
import { useAuth } from './useAuth';
import { throttleSeconds, toShownError, useCountdown, type ShownError } from './useLogin';

export const MSG_NATIONAL_ID_INVALID = 'کد ملی معتبر نیست';
export const MSG_PASSWORD_REQUIRED = 'رمز عبور را وارد کنید';

/** National ID + password. Nothing is sent until both pass the shared rules; the password never leaves component state. */
export function PasswordForm() {
  const { login } = useAuth();
  const [nationalId, setNationalId] = useState('');
  const [password, setPassword] = useState('');
  const [show, setShow] = useState(false);
  const [errors, setErrors] = useState<{ nationalId?: string; password?: string }>({});
  const [serverError, setServerError] = useState<ShownError | null>(null);
  const [pending, setPending] = useState(false);
  const busy = useRef(false); // synchronous guard: state updates are too late for a double submit
  const lock = useCountdown();

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (busy.current || lock.remaining > 0) return;
    const next = {
      nationalId: isValidIranianNationalId(nationalId) ? undefined : MSG_NATIONAL_ID_INVALID,
      password: password.length > 0 ? undefined : MSG_PASSWORD_REQUIRED,
    };
    setErrors(next);
    if (next.nationalId || next.password) {
      document.getElementById(next.nationalId ? 'login-national-id' : 'login-password')?.focus(); // first invalid field
      return;
    }

    busy.current = true;
    setPending(true);
    setServerError(null);
    try {
      await login(nationalId, password); // success: AuthProvider holds the user and LoginPage redirects
    } catch (err) {
      setServerError(toShownError(err));
      setPassword('');
      const wait = throttleSeconds(err);
      if (wait > 0) lock.start(wait);
    } finally {
      busy.current = false;
      setPending(false);
    }
  };

  const locked = lock.remaining > 0;
  return (
    // method=post: credentials can never end up in the URL even if JS fails to attach.
    <form method="post" onSubmit={(e) => void onSubmit(e)} noValidate className="flex flex-col gap-4">
      <Field id="login-national-id" label="کد ملی" error={errors.nationalId}>
        <Input
          id="login-national-id"
          name="nationalId"
          dir="ltr"
          inputMode="numeric"
          autoComplete="username"
          value={nationalId}
          onChange={(e) => setNationalId(normalizeDigits(e.target.value))}
          aria-invalid={!!errors.nationalId}
          aria-describedby={errors.nationalId ? 'login-national-id-error' : undefined}
        />
      </Field>
      <Field id="login-password" label="رمز عبور" error={errors.password}>
        <div className="flex gap-2">
          <Input
            id="login-password"
            name="password"
            type={show ? 'text' : 'password'}
            dir="ltr"
            autoComplete="current-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            aria-invalid={!!errors.password}
            aria-describedby={errors.password ? 'login-password-error' : undefined}
          />
          <button
            type="button"
            aria-pressed={show}
            onClick={() => setShow((s) => !s)}
            className={cn('min-h-10 shrink-0 rounded-md border border-input-border bg-surface px-3 text-sm text-foreground', FOCUS_RING)}
          >
            نمایش رمز عبور
          </button>
        </div>
      </Field>
      <ServerError error={serverError} remaining={lock.remaining} />
      <Button type="submit" disabled={pending || locked}>
        {pending ? 'در حال ورود…' : 'ورود'}
      </Button>
    </form>
  );
}
