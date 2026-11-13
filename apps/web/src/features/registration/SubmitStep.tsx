import { forwardRef } from 'react';
import { Link } from 'react-router';
import { buttonVariants } from '@/components/ui/button';
import { FOCUS_RING } from '@/lib/ui';
import { cn } from '@/lib/utils';
import { ROLE_INFO, type Role } from './model';

/** Static result page. Registration creates no session: the next step is logging in with the password. */
export const SubmitStep = forwardRef<HTMLHeadingElement, { role: Role; status: 'pending_review' | 'approved' }>(function SubmitStep({ role, status }, ref) {
  const info = ROLE_INFO[role];
  return (
    <section className="flex flex-col gap-4 text-center" aria-live="polite">
      <h2 ref={ref} tabIndex={-1} className="text-xl font-bold">
        {status === 'approved' ? 'ثبت‌نام شما کامل شد' : 'ثبت‌نام شما انجام شد'}
      </h2>
      {status === 'approved' ? (
        <p className="text-foreground-secondary">حساب {info.title} شما فعال شد. اکنون می‌توانید با کد ملی و رمز عبور وارد شوید.</p>
      ) : (
        <>
          <p className="text-foreground-secondary">مدارک شما در حال بررسی است. پس از بررسی، نتیجه از طریق پیامک به شما اطلاع داده می‌شود.</p>
          <p className="text-sm">
            زمان بررسی برای {info.title}: <strong>{info.sla}</strong>
          </p>
          <p className="text-sm text-foreground-secondary">تا پایان بررسی، حساب شما در وضعیت «در انتظار تأیید» است.</p>
        </>
      )}
      <Link to="/login" className={cn(buttonVariants(), FOCUS_RING, 'self-center')}>
        ورود
      </Link>
    </section>
  );
});
