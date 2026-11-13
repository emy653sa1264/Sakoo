import { Link } from 'react-router';
import { Button, buttonVariants } from '@/components/ui/button';
import { FOCUS_RING } from '@/lib/ui';
import { cn } from '@/lib/utils';

export const MSG_TERMS_REQUIRED = 'برای ثبت نهایی باید قوانین را بپذیرید';

/** Final confirmation: terms checkbox + submit. Submit stays disabled until the terms are accepted and every required document is uploaded. */
export function TermsStep({
  accepted,
  onAccept,
  docsReady,
  pending,
  onSubmit,
}: {
  accepted: boolean;
  onAccept: (v: boolean) => void;
  docsReady: boolean;
  pending: boolean;
  onSubmit: () => void;
}) {
  return (
    <form
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        onSubmit();
      }}
      className="flex flex-col gap-4"
    >
      <label className="flex min-h-11 items-start gap-3 text-sm">
        <input
          id="reg-acceptTerms"
          type="checkbox"
          checked={accepted}
          onChange={(e) => onAccept(e.target.checked)}
          className={cn('mt-0.5 size-5 shrink-0', FOCUS_RING)}
        />
        <span>
          <Link to="/terms" target="_blank" rel="noopener noreferrer" className={cn('font-medium text-primary underline', FOCUS_RING)}>
            قوانین و شرایط استفاده
          </Link>{' '}
          را خوانده‌ام و می‌پذیرم (در برگهٔ جدید باز می‌شود).
        </span>
      </label>
      {!docsReady ? (
        <p role="alert" className="rounded-md bg-danger-soft p-3 text-sm text-danger-soft-foreground">
          همهٔ مدارک الزامی هنوز بارگذاری نشده‌اند؛ به مرحلهٔ مدارک برگردید.
        </p>
      ) : null}
      <Button type="submit" disabled={pending || !accepted || !docsReady}>
        {pending ? 'در حال ثبت…' : 'ثبت نهایی'}
      </Button>
    </form>
  );
}

/** /terms until the administrator provides the text. No legal text is invented here. */
export function TermsPage() {
  return (
    <section className="mx-auto flex max-w-md flex-col items-center gap-4 rounded-lg border border-border bg-surface p-8 text-center">
      <h1 className="text-2xl font-bold">قوانین و شرایط استفاده</h1>
      <p className="text-foreground-secondary">متن قوانین توسط مدیر سامانه ارائه می‌شود و هنوز در این بخش درج نشده است.</p>
      <Link to="/" className={cn(buttonVariants({ variant: 'outline' }), FOCUS_RING)}>
        بازگشت به صفحهٔ اصلی
      </Link>
    </section>
  );
}
