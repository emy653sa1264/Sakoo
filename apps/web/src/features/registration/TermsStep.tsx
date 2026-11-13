import { Link } from 'react-router';
import { Button, buttonVariants } from '@/components/ui/button';
import { FOCUS_RING } from '@/lib/ui';
import { cn } from '@/lib/utils';
import { DOC_LABELS, isDocType } from './model';

/** Review page before the final submit: the terms link, the placeholder notice and any missing documents. Consent was given at account creation. */
export function TermsStep({
  missing,
  pending,
  onSubmit,
  onBackToDocs,
}: {
  missing: string[];
  pending: boolean;
  onSubmit: () => void;
  onBackToDocs: () => void;
}) {
  const names = missing.map((t) => (isDocType(t) ? DOC_LABELS[t] : t));
  return (
    <form
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        onSubmit();
      }}
      className="flex flex-col gap-4"
    >
      <p className="text-sm">
        با ثبت نهایی، مدارک و اطلاعات شما برای بررسی ارسال می‌شود. متن{' '}
        <Link to="/terms" target="_blank" rel="noopener noreferrer" className={cn('font-medium text-primary underline', FOCUS_RING)}>
          قوانین و شرایط استفاده
        </Link>{' '}
        (در برگهٔ جدید باز می‌شود) را می‌توانید مرور کنید.
      </p>
      <p className="text-sm text-foreground-secondary">متن قوانین توسط مدیر سامانه ارائه می‌شود و ممکن است هنوز درج نشده باشد.</p>
      {names.length > 0 ? (
        <div role="alert" className="flex flex-col gap-2 rounded-md bg-danger-soft p-3 text-sm text-danger-soft-foreground">
          <p>این مدارک الزامی هنوز ثبت نشده‌اند:</p>
          <ul className="ms-5 list-disc">
            {names.map((n) => (
              <li key={n}>{n}</li>
            ))}
          </ul>
          <button type="button" onClick={onBackToDocs} className={cn('min-h-10 self-start rounded-md border border-input-border bg-surface px-3 text-foreground', FOCUS_RING)}>
            بازگشت به مدارک
          </button>
        </div>
      ) : null}
      <Button type="submit" disabled={pending || names.length > 0}>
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
