import { Link } from 'react-router';
import { toPersianDigits } from '@sakko/web-common';
import { buttonVariants } from '@/components/ui/button';
import { useAuth } from '@/features/auth/useAuth';
import { FOCUS_RING } from '@/lib/ui';
import { cn } from '@/lib/utils';
import { SLOGAN } from './nav';

/** Honest placeholder for a feature that is not built yet: names it and the phase it arrives in. Never fake content. */
export function ComingSoon({ feature, phase }: { feature: string; phase: number }) {
  return (
    <section className="mx-auto flex max-w-md flex-col items-center gap-4 rounded-lg border border-border bg-surface p-8 text-center">
      <h1 className="text-2xl font-bold">{feature}</h1>
      <p className="text-foreground-secondary">این بخش هنوز آماده نیست و در فاز {toPersianDigits(String(phase))} راه‌اندازی می‌شود.</p>
      <Link to="/" className={cn(buttonVariants({ variant: 'outline' }), FOCUS_RING)}>
        بازگشت به صفحهٔ اصلی
      </Link>
    </section>
  );
}

export function Home() {
  const { user } = useAuth();
  return (
    <section className="flex flex-col items-center gap-4 py-12 text-center">
      <h1 className="text-2xl font-bold lg:text-3xl">به سکو خوش آمدید</h1>
      {/* Slogan placement 3 of 3: under the main title. */}
      <p className="text-lg text-foreground-secondary">{SLOGAN}</p>
      {user ? null : (
        <div className="mt-4 flex gap-3">
          <Link to="/register" className={buttonVariants()}>
            ثبت‌نام
          </Link>
          <Link to="/login" className={buttonVariants({ variant: 'outline' })}>
            ورود
          </Link>
        </div>
      )}
    </section>
  );
}

export function NotFound() {
  return (
    <section className="mx-auto flex max-w-md flex-col items-center gap-4 rounded-lg border border-border bg-surface p-8 text-center">
      <h1 className="text-xl font-bold">صفحه‌ای که دنبالش هستید وجود ندارد</h1>
      <Link to="/" className={cn('text-sm font-medium text-primary underline', FOCUS_RING)}>
        بازگشت به صفحهٔ اصلی
      </Link>
    </section>
  );
}

/** Admin staff use the separate admin panel. Deliberately contains no link or address to it. */
export function StaffNotice() {
  const { logout, logoutLocally, logoutError } = useAuth();
  return (
    <section role="alert" className="mx-auto flex max-w-md flex-col items-center gap-4 rounded-lg border border-border bg-surface p-8 text-center">
      <h1 className="text-xl font-bold">پنل مدیریت جداگانه است</h1>
      <p className="text-sm text-foreground-secondary">حساب شما از نوع مدیریتی است و از این برنامه استفاده نمی‌کند. برای استفاده از برنامه با یک حساب کاربری عادی وارد شوید.</p>
      <button type="button" onClick={() => void logout()} className={cn(buttonVariants({ variant: 'outline' }))}>
        خروج
      </button>
      {logoutError ? (
        <div className="flex flex-col gap-2 text-sm text-danger">
          <p>{logoutError}</p>
          <p>نشست روی سرور تا انقضا معتبر می‌ماند.</p>
          <button type="button" onClick={logoutLocally} className={cn(buttonVariants({ variant: 'outline' }))}>
            خروج فقط از این دستگاه
          </button>
        </div>
      ) : null}
    </section>
  );
}
