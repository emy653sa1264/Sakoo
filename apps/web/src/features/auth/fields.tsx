import { useEffect, useRef } from 'react';
import { Link } from 'react-router';
import { FOCUS_RING } from '@/lib/ui';
import { cn } from '@/lib/utils';
import type { ShownError } from './useLogin';
import { formatRemaining } from './useLogin';

/** Label + control + inline error wiring (aria-describedby). */
export function Field({ id, label, error, children }: { id: string; label: string; error?: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-2">
      <label htmlFor={id} className="text-sm font-medium">
        {label}
      </label>
      {children}
      {error ? (
        <p id={`${id}-error`} role="alert" className="text-sm text-danger-soft-foreground">
          {error}
        </p>
      ) : null}
    </div>
  );
}

/** Server message; ACCOUNT_UNVERIFIED offers the way forward. The live countdown sits OUTSIDE the alert so it is not re-announced every second. */
export function ServerError({ error, remaining }: { error: ShownError | null; remaining: number }) {
  const alertRef = useRef<HTMLParagraphElement>(null);
  // A new error moves focus to the summary so keyboard and screen-reader users land on it.
  useEffect(() => {
    if (error) alertRef.current?.focus();
  }, [error]);
  if (!error) return null;
  return (
    <div className="flex flex-col gap-2">
      <p ref={alertRef} tabIndex={-1} role="alert" className="rounded-md bg-danger-soft p-3 text-sm text-danger-soft-foreground">
        {error.message}
      </p>
      {remaining > 0 ? (
        <p className="text-sm text-foreground-secondary">
          زمان باقی‌مانده تا تلاش بعدی: <bdi dir="ltr">{formatRemaining(remaining)}</bdi>
        </p>
      ) : null}
      {error.code === 'ACCOUNT_UNVERIFIED' ? (
        <Link to="/register" className={cn('text-sm font-medium text-primary underline', FOCUS_RING)}>
          ادامهٔ ثبت‌نام
        </Link>
      ) : null}
    </div>
  );
}
