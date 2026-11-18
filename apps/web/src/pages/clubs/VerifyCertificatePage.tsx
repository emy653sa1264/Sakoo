import { normalizeCertificateCode } from '@seko/shared';
import { useQuery } from '@tanstack/react-query';
import { Loader2, QrCode, Search, ShieldCheck, ShieldX } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { useNavigate, useParams } from 'react-router';
import { Logo } from '@/components/brand/Logo';
import { StatusBadge } from '@/components/common/StatusBadge';
import { Button } from '@/components/ui/button';
import { clubKeys, verifyCertificate } from '@/features/clubs/api';
import { IndicatorList } from '@/features/clubs/Indicators';
import { ApiError } from '@/lib/api';
import { faDate } from '@/lib/format';
import { cn } from '@/lib/utils';

const FORMAT_MESSAGE = 'شمارهٔ گواهی را به شکل SK-180-0427 وارد کنید.';

/**
 * `/verify-certificate` and `/verify-certificate/:code` (board 07 «استعلام عمومی»): public, no sign-in.
 * The API response never contains national id, mobile or user ids, so nothing private can be shown.
 */
export function VerifyCertificatePage() {
  const { code: raw } = useParams();
  const navigate = useNavigate();
  const code = raw ? normalizeCertificateCode(raw) : null;
  const [text, setText] = useState(raw ?? '');
  const [formatError, setFormatError] = useState<string>();
  useEffect(() => setText(raw ?? ''), [raw]);

  const q = useQuery({ queryKey: clubKeys.verify(code ?? ''), queryFn: () => verifyCertificate(code!), enabled: !!code, retry: false });

  function submit(e: FormEvent) {
    e.preventDefault();
    const c = normalizeCertificateCode(text);
    if (!c) {
      setFormatError(FORMAT_MESSAGE);
      return;
    }
    setFormatError(undefined);
    navigate(`/verify-certificate/${c}`);
  }

  const notFound = q.error instanceof ApiError && q.error.status === 404;
  const r = q.data;

  return (
    <div className="mx-auto max-w-[480px] px-4 py-8 sm:py-12">
      <div className="rounded-card bg-white p-5 shadow-card sm:p-6">
        <div className="flex items-center justify-between gap-3">
          <Logo size="sm" />
          <h1 className="text-sm font-medium text-ink-2">استعلام گواهی</h1>
        </div>

        <form onSubmit={submit} noValidate className="mt-5">
          <label htmlFor="cert-code" className="sr-only">
            شمارهٔ گواهی
          </label>
          <div className="relative">
            <input
              id="cert-code"
              dir="ltr"
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder="SK-180-0427"
              autoComplete="off"
              spellCheck={false}
              maxLength={40}
              aria-invalid={formatError ? true : undefined}
              aria-describedby={formatError ? 'cert-code-msg' : undefined}
              className="h-12 w-full rounded-control border border-line bg-white ps-3.5 pe-11 text-left text-[15px] font-semibold tracking-wide text-ink uppercase outline-none focus:border-primary focus:ring-3 focus:ring-primary/20"
            />
            <QrCode className="pointer-events-none absolute right-3.5 top-1/2 size-5 -translate-y-1/2 text-primary" aria-hidden="true" />
          </div>
          {formatError && (
            <p id="cert-code-msg" className="mt-2 text-[13px] text-danger">
              {formatError}
            </p>
          )}
          <Button type="submit" className="mt-3 w-full">
            <Search data-icon="inline-start" aria-hidden="true" />
            استعلام
          </Button>
        </form>

        {raw && !code && !formatError && <p className="mt-4 text-sm text-danger">{FORMAT_MESSAGE}</p>}

        {q.isLoading && (
          <p role="status" className="mt-5 flex items-center justify-center gap-2 text-sm text-ink-2">
            <Loader2 className="size-4 animate-spin" aria-hidden="true" />
            در حال استعلام…
          </p>
        )}

        {(notFound || (q.error && !notFound)) && (
          <div role="alert" className="mt-5 rounded-card bg-danger-50 p-5 text-center">
            <ShieldX className="mx-auto size-8 text-danger" aria-hidden="true" />
            <p className="mt-2 font-bold text-danger">{q.error?.message}</p>
          </div>
        )}

        {r && (
          <section aria-live="polite" className="mt-5 space-y-4">
            <div className={cn('rounded-card border p-6 text-center', r.valid ? 'border-success/30 bg-success-50' : 'border-danger/30 bg-danger-50')}>
              <span className={cn('mx-auto grid size-14 place-items-center rounded-full text-white', r.valid ? 'bg-success' : 'bg-danger')}>
                {r.valid ? <ShieldCheck className="size-7" aria-hidden="true" /> : <ShieldX className="size-7" aria-hidden="true" />}
              </span>
              <p className={cn('mt-3 text-lg font-extrabold', r.valid ? 'text-success' : 'text-danger')}>
                {r.valid ? 'این گواهی معتبر است' : 'این گواهی باطل شده است'}
              </p>
              <p className="mt-1 text-[12px] text-ink-2">
                {r.valid ? 'صادرشده توسط سکو · ثبت در دفتر گواهی‌ها' : 'این گواهی دیگر اعتبار ندارد.'}
              </p>
            </div>
            <dl className="divide-y divide-line rounded-card border border-line">
              {[
                ['دارنده', r.holderName],
                ['دستاورد', r.clubTitle],
                ['رشته', r.discipline],
                ['تاریخ صدور', faDate(r.issuedAt)],
              ].map(([k, v]) => (
                <div key={k} className="flex items-center justify-between gap-3 p-4 text-sm">
                  <dt className="text-ink-2">{k}</dt>
                  <dd className="font-bold text-ink">{v}</dd>
                </div>
              ))}
              <div className="flex items-center justify-between gap-3 p-4 text-sm">
                <dt className="text-ink-2">وضعیت</dt>
                <dd>
                  {r.valid ? <StatusBadge status="approved" label="فعال" /> : <StatusBadge status="rejected" label="باطل‌شده" />}
                </dd>
              </div>
            </dl>
            {r.indicators?.length ? (
              <div>
                <h2 className="mb-2 text-sm font-extrabold text-ink">شاخص‌های ثبت‌شده</h2>
                <IndicatorList items={r.indicators} className="sm:grid-cols-2" />
              </div>
            ) : null}
          </section>
        )}

        <p className="mt-5 text-center text-[12px] leading-6 text-ink-2">اطلاعات شخصی مانند کد ملی در استعلام عمومی نمایش داده نمی‌شود.</p>
      </div>
    </div>
  );
}

export default VerifyCertificatePage;
