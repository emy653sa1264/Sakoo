import { Award } from 'lucide-react';
import { Logo } from '@/components/brand/Logo';
import { faDate } from '@/lib/format';
import { cn } from '@/lib/utils';
import { QrCode } from './QrCode';
import type { Certificate } from './types';

/** Short host + path shown under the QR (board 07 «seko.ir/verify»). */
const shortUrl = (url: string) => {
  try {
    const u = new URL(url);
    return `${u.host}${u.pathname.replace(/\/[^/]*$/, '')}`;
  } catch {
    return url;
  }
};

function Medal({ slug }: { slug: string }) {
  return (
    <div className="grid size-28 place-items-center rounded-full bg-gradient-to-b from-[#F6C453] to-saffron p-1.5 shadow-[0_10px_30px_-8px_rgb(232_163_23/0.7)] sm:size-32">
      <div className="grid size-full place-items-center rounded-full border-2 border-white/50 text-center text-navy">
        <div>
          {slug === '180' ? <p className="text-[30px] leading-none font-black">۱۸۰°</p> : <Award className="mx-auto size-9" aria-hidden="true" />}
          <p className="mt-1 text-[11px] font-bold">تأییدشده</p>
        </div>
      </div>
    </div>
  );
}

/**
 * The official certificate (board 07 «گواهی دیجیتال با هویت رسمی سکو»). Skill badges never use this template.
 * Prints on one landscape page.
 */
export function CertificateCard({ cert, className }: { cert: Certificate; className?: string }) {
  const revoked = cert.status === 'revoked';
  const issued = faDate(cert.issuedAt);
  return (
    <article
      aria-label={`گواهی ${cert.code}`}
      className={cn(
        'relative grid overflow-hidden rounded-card bg-white shadow-card md:grid-cols-[230px_1fr] print:shadow-none print:[-webkit-print-color-adjust:exact] print:[print-color-adjust:exact]',
        className,
      )}
    >
      <aside className="flex flex-col items-center gap-6 bg-navy p-6 text-white md:items-stretch md:justify-between md:p-7">
        <Logo variant="onDark" size="sm" />
        <div className="md:-me-14 md:self-end">
          <Medal slug={cert.clubSlug} />
        </div>
        <div className="flex items-center gap-4 md:flex-col md:items-end md:gap-3">
          <QrCode value={cert.qrPayload} label={`کد QR استعلام گواهی ${cert.code}`} className="size-28 rounded-[12px] p-2 md:size-32" />
          <p className="text-[12px] leading-5 text-white/70 md:text-end">
            برای استعلام اسکن کنید
            <span dir="ltr" className="block">
              {shortUrl(cert.qrPayload)}
            </span>
          </p>
        </div>
      </aside>

      <div className="relative m-3 overflow-hidden rounded-[18px] border border-saffron/40 p-6 sm:m-4 sm:p-9 md:ps-16">
        <span
          aria-hidden="true"
          className="pointer-events-none absolute -bottom-40 -start-24 size-[420px] rounded-full border-[48px] border-saffron-50"
        />
        <div className="relative">
          <p className="text-base font-bold text-ink-2">گواهی رسمی دستاورد</p>
          <p className="mt-2 text-[28px] leading-tight font-black text-ink sm:text-[40px]">{cert.clubTitle}</p>
          <p className="mt-5 text-sm text-ink-2">بدین‌وسیله تأیید می‌شود که</p>
          <h1 className="mt-2 text-[30px] leading-tight font-black text-primary sm:text-[40px]">{cert.holderName}</h1>
          <hr className="my-5 border-line" />
          <p className="max-w-[560px] text-[15px] leading-8 text-ink-2">
            {`${cert.level} را مطابق استاندارد داوری سکو اجرا کرده و ویدیوی ارسالی ایشان توسط هیئت داوران بازبینی و تأیید شده است.`}
          </p>
          <dl className="mt-8 grid grid-cols-2 gap-x-6 gap-y-4 sm:mt-14 sm:grid-cols-4">
            <div>
              <dt className="text-[12px] text-ink-2">شمارهٔ گواهی</dt>
              <dd dir="ltr" className="mt-1 text-right text-base font-black text-ink">
                {cert.code}
              </dd>
            </div>
            <div>
              <dt className="text-[12px] text-ink-2">تاریخ صدور</dt>
              <dd className="mt-1 text-base font-black text-ink">{issued}</dd>
            </div>
            <div>
              <dt className="text-[12px] text-ink-2">رشته</dt>
              <dd className="mt-1 text-base font-black text-ink">{cert.discipline}</dd>
            </div>
            <div className="text-ink-2">
              <svg viewBox="0 0 120 32" className="h-8 w-28 text-primary" aria-hidden="true">
                <path d="M4 22 C14 4, 20 30, 30 16 S 44 6, 52 20 S 70 26, 80 12 S 100 10, 116 14" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
              </svg>
              <p className="mt-1 text-[12px]">رئیس هیئت داوران</p>
            </div>
          </dl>
        </div>
        {revoked && (
          <div className="absolute inset-0 grid place-items-center bg-white/60">
            <p className="-rotate-12 rounded-card border-4 border-danger px-6 py-3 text-2xl font-black text-danger">باطل شده</p>
          </div>
        )}
      </div>
    </article>
  );
}
