import { mobileSchema, toAsciiDigits } from '@seko/shared';
import { AlertCircle, Eye, EyeOff, Smartphone } from 'lucide-react';
import { useEffect, useId, useState, type ComponentProps, type ReactNode } from 'react';
import { REQUIRED_LABEL } from '@/components/common/RequiredMark';
import { Input } from '@/components/ui/input';
import { faNum } from '@/lib/format';
import { cn } from '@/lib/utils';

/**
 * Label + control + error/hint. The control receives `id`, `aria-invalid`, `aria-required`, `aria-describedby` via
 * render prop. `required` adds the red asterisk (see RequiredMark.tsx); `optional` adds «(اختیاری)».
 */
export function Field({
  label,
  required,
  optional,
  hint,
  error,
  className,
  children,
}: {
  label: ReactNode;
  required?: boolean;
  optional?: boolean;
  hint?: ReactNode;
  error?: string;
  className?: string;
  children: (p: { id: string; 'aria-invalid'?: true; 'aria-required'?: true; 'aria-describedby'?: string }) => ReactNode;
}) {
  const id = useId();
  const msgId = `${id}-msg`;
  return (
    <div className={cn('space-y-2', className)}>
      <label htmlFor={id} className={cn('block text-sm font-bold text-ink', required && REQUIRED_LABEL)}>
        {label}
        {optional && <span className="ms-1 text-xs font-normal text-ink-2">(اختیاری)</span>}
      </label>
      {children({
        id,
        'aria-invalid': error ? true : undefined,
        'aria-required': required ? true : undefined,
        'aria-describedby': error || hint ? msgId : undefined,
      })}
      {error ? (
        <p id={msgId} className="text-[13px] text-danger">
          {error}
        </p>
      ) : hint ? (
        <p id={msgId} className="text-[13px] text-ink-2">
          {hint}
        </p>
      ) : null}
    </div>
  );
}

/** Mobile input (LTR digits, phone icon on the left as on board 03). */
export function MobileInput({ className, ...props }: ComponentProps<typeof Input>) {
  return (
    <div className="relative">
      <Input
        type="tel"
        inputMode="tel"
        autoComplete="tel"
        dir="ltr"
        placeholder="۰۹۱۲ ۳۴۵ ۶۷۸۹"
        className={cn('ps-11 text-end', className)}
        {...props}
      />
      <Smartphone className="pointer-events-none absolute left-4 top-1/2 size-4 -translate-y-1/2 text-ink-2" aria-hidden="true" />
    </div>
  );
}

/** Password input with a show/hide toggle. */
export function PasswordInput({ className, ...props }: ComponentProps<typeof Input>) {
  const [shown, setShown] = useState(false);
  return (
    <div className="relative">
      <Input type={shown ? 'text' : 'password'} dir="ltr" className={cn('ps-12 text-end', className)} {...props} />
      <button
        type="button"
        onClick={() => setShown((s) => !s)}
        aria-label={shown ? 'پنهان کردن رمز عبور' : 'نمایش رمز عبور'}
        className="absolute left-1 top-1/2 grid size-10 -translate-y-1/2 place-items-center rounded-control text-ink-2 hover:text-ink"
      >
        {shown ? <EyeOff className="size-4" aria-hidden="true" /> : <Eye className="size-4" aria-hidden="true" />}
      </button>
    </div>
  );
}

/** One-time code input: digits only (Persian digits accepted), 6 long, autofill-friendly. */
export function CodeInput({ value, onChange, className, ...props }: Omit<ComponentProps<typeof Input>, 'onChange' | 'value'> & { value: string; onChange: (v: string) => void }) {
  return (
    <Input
      inputMode="numeric"
      autoComplete="one-time-code"
      dir="ltr"
      maxLength={6}
      value={faNum(value)}
      onChange={(e) => onChange(toAsciiDigits(e.target.value).replace(/\D/g, '').slice(0, 6))}
      className={cn('text-center text-xl font-bold tracking-[0.5em]', className)}
      {...props}
    />
  );
}

/** Error banner for server errors. */
export function FormAlert({ children, className }: { children: ReactNode; className?: string }) {
  if (!children) return null;
  return (
    <div role="alert" className={cn('flex items-start gap-2 rounded-control bg-danger-50 p-3 text-sm text-danger', className)}>
      <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
      <span>{children}</span>
    </div>
  );
}

/** Normalized `09XXXXXXXXX` or an error message. */
export function checkMobile(v: string): { mobile?: string; error?: string } {
  const r = mobileSchema.safeParse(v);
  return r.success ? { mobile: r.data } : { error: r.error.issues[0]?.message ?? 'شماره موبایل معتبر نیست.' };
}

/** Seconds-left countdown; `start(n)` restarts it. */
export function useCountdown() {
  const [left, setLeft] = useState(0);
  useEffect(() => {
    if (left <= 0) return;
    const t = setTimeout(() => setLeft((s) => s - 1), 1000);
    return () => clearTimeout(t);
  }, [left]);
  return { left, start: (n: number) => setLeft(n) };
}

/** «۰:۵۹» */
export const faClock = (s: number) => faNum(`${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`);

export const OTP_RESEND_SECONDS = 60;
