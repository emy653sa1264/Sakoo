import type { CertificateTheme } from '@seko/shared';
import { Award } from 'lucide-react';
import type { CSSProperties, ReactNode } from 'react';
import { Logo } from '@/components/brand/Logo';
import { faDate } from '@/lib/format';
import { publicFileUrl } from '@/lib/public-files';
import { cn } from '@/lib/utils';
import { IndicatorList } from './Indicators';
import { QrCode } from './QrCode';
import type { Certificate } from './types';

/** Look of certificates issued before templates existed (also the fallback for any missing theme). */
export const DEFAULT_THEME: CertificateTheme = { preset: 'classic', primaryColor: '#121A4A', accentColor: '#E8A317', heading: 'گواهی رسمی دستاورد' };

/** Short host + path shown under the QR (board 07 «seko.ir/verify»). */
const shortUrl = (url: string) => {
  try {
    const u = new URL(url);
    return `${u.host}${u.pathname.replace(/\/[^/]*$/, '')}`;
  } catch {
    return url;
  }
};

function Medal({ slug, accent, primary }: { slug: string; accent: string; primary: string }) {
  return (
    <div
      className="grid size-28 place-items-center rounded-full p-1.5 shadow-[0_10px_30px_-8px_rgb(0_0_0/0.45)] sm:size-32"
      style={{ background: `linear-gradient(180deg, color-mix(in srgb, ${accent} 70%, white), ${accent})` }}
    >
      <div className="grid size-full place-items-center rounded-full border-2 border-white/50 text-center" style={{ color: primary }}>
        <div>
          {slug === '180' ? <p className="text-[30px] leading-none font-black">۱۸۰°</p> : <Award className="mx-auto size-9" aria-hidden="true" />}
          <p className="mt-1 text-[11px] font-bold">تأییدشده</p>
        </div>
      </div>
    </div>
  );
}

function Signature({ color }: { color: string }) {
  return (
    <div className="text-ink-2">
      <svg viewBox="0 0 120 32" className="h-8 w-28" style={{ color }} aria-hidden="true">
        <path d="M4 22 C14 4, 20 30, 30 16 S 44 6, 52 20 S 70 26, 80 12 S 100 10, 116 14" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
      </svg>
      <p className="mt-1 text-[12px]">رئیس هیئت داوران</p>
    </div>
  );
}

function Brand({ theme, onDark }: { theme: CertificateTheme; onDark?: boolean }) {
  if (!theme.logoFileId) return <Logo variant={onDark ? 'onDark' : undefined} size="sm" />;
  return (
    <img
      src={publicFileUrl(theme.logoFileId)}
      alt="لوگوی گواهی"
      className={cn('h-12 w-auto max-w-[160px] object-contain', onDark && 'rounded-[10px] bg-white p-1.5')}
    />
  );
}

function Meta({ cert, theme, children }: { cert: Certificate; theme: CertificateTheme; children?: ReactNode }) {
  return (
    <dl className="grid grid-cols-2 gap-x-6 gap-y-4 sm:grid-cols-4">
      <div>
        <dt className="text-[12px] text-ink-2">شمارهٔ گواهی</dt>
        <dd dir="ltr" className="mt-1 text-right text-base font-black text-ink">
          {cert.code}
        </dd>
      </div>
      <div>
        <dt className="text-[12px] text-ink-2">تاریخ صدور</dt>
        <dd className="mt-1 text-base font-black text-ink">{faDate(cert.issuedAt)}</dd>
      </div>
      <div>
        <dt className="text-[12px] text-ink-2">رشته</dt>
        <dd className="mt-1 text-base font-black text-ink">{cert.discipline}</dd>
      </div>
      {children ?? <Signature color={theme.primaryColor} />}
    </dl>
  );
}

const bodyOf = (cert: Certificate, theme: CertificateTheme) =>
  theme.bodyText || `${cert.level} را مطابق استاندارد داوری سکو اجرا کرده و ویدیوی ارسالی ایشان توسط هیئت داوران بازبینی و تأیید شده است.`;

function RevokedStamp() {
  return (
    <div className="absolute inset-0 z-10 grid place-items-center bg-white/60">
      <p className="-rotate-12 rounded-card border-4 border-danger px-6 py-3 text-2xl font-black text-danger">باطل شده</p>
    </div>
  );
}

function Qr({ cert, className, light }: { cert: Certificate; className?: string; light?: boolean }) {
  return (
    <div className={cn('flex items-center gap-4', className)}>
      <QrCode value={cert.qrPayload} label={`کد QR استعلام گواهی ${cert.code}`} className="size-28 rounded-[12px] p-2 md:size-32" />
      <p className={cn('text-[12px] leading-5', light ? 'text-white/70' : 'text-ink-2')}>
        برای استعلام اسکن کنید
        <span dir="ltr" className="block">
          {shortUrl(cert.qrPayload)}
        </span>
      </p>
    </div>
  );
}

const SHELL =
  'relative overflow-hidden rounded-card bg-white shadow-card print:shadow-none print:[-webkit-print-color-adjust:exact] print:[print-color-adjust:exact]';

/** Board 07 layout: dark side panel with medal and QR, framed body. */
function Classic({ cert, theme }: { cert: Certificate; theme: CertificateTheme }) {
  const { primaryColor: primary, accentColor: accent } = theme;
  return (
    <div className="grid md:grid-cols-[230px_1fr]">
      <aside className="flex flex-col items-center gap-6 p-6 text-white md:items-stretch md:justify-between md:p-7" style={{ background: primary }}>
        <Brand theme={theme} onDark />
        <div className="md:-me-14 md:self-end">
          <Medal slug={cert.clubSlug} accent={accent} primary={primary} />
        </div>
        <Qr cert={cert} light className="md:flex-col md:items-end md:gap-3 [&>p]:md:text-end" />
      </aside>
      <div className="relative m-3 overflow-hidden rounded-[18px] border p-6 sm:m-4 sm:p-9 md:ps-16" style={{ borderColor: `color-mix(in srgb, ${accent} 40%, transparent)` }}>
        <span
          aria-hidden="true"
          className="pointer-events-none absolute -bottom-40 -start-24 size-[420px] rounded-full border-[48px]"
          style={{ borderColor: `color-mix(in srgb, ${accent} 12%, white)` }}
        />
        <div className="relative">
          <p className="text-base font-bold text-ink-2">{theme.heading}</p>
          <p className="mt-2 text-[28px] leading-tight font-black text-ink sm:text-[40px]">{cert.clubTitle}</p>
          <p className="mt-5 text-sm text-ink-2">بدین‌وسیله تأیید می‌شود که</p>
          <h1 className="mt-2 text-[30px] leading-tight font-black sm:text-[40px]" style={{ color: primary }}>
            {cert.holderName}
          </h1>
          <hr className="my-5 border-line" />
          <p className="max-w-[560px] text-[15px] leading-8 text-ink-2">{bodyOf(cert, theme)}</p>
          <IndicatorList items={cert.indicators} className="mt-6" />
          <div className={cert.indicators?.length ? 'mt-8' : 'mt-8 sm:mt-14'}>
            <Meta cert={cert} theme={theme} />
          </div>
        </div>
      </div>
    </div>
  );
}

/** Centered, ceremonial: double accent frame, corner ornaments, crest on top. */
function Royal({ cert, theme }: { cert: Certificate; theme: CertificateTheme }) {
  const { primaryColor: primary, accentColor: accent } = theme;
  const corner = 'pointer-events-none absolute size-10 border-2';
  return (
    <div className="p-3 sm:p-4" style={{ background: `color-mix(in srgb, ${accent} 8%, white)` }}>
      <div className="relative rounded-[14px] border-[3px] p-1.5" style={{ borderColor: accent }}>
        <div className="relative rounded-[10px] border bg-white px-6 py-8 text-center sm:px-14 sm:py-12" style={{ borderColor: `color-mix(in srgb, ${accent} 60%, white)` }}>
          <span aria-hidden="true" className={cn(corner, 'start-2 top-2 border-e-0 border-b-0')} style={{ borderColor: primary }} />
          <span aria-hidden="true" className={cn(corner, 'end-2 top-2 border-s-0 border-b-0')} style={{ borderColor: primary }} />
          <span aria-hidden="true" className={cn(corner, 'start-2 bottom-2 border-e-0 border-t-0')} style={{ borderColor: primary }} />
          <span aria-hidden="true" className={cn(corner, 'end-2 bottom-2 border-s-0 border-t-0')} style={{ borderColor: primary }} />
          <div className="flex justify-center">
            <Brand theme={theme} />
          </div>
          <p className="mt-5 text-sm font-bold tracking-wide" style={{ color: accent }}>
            {theme.heading}
          </p>
          <p className="mt-2 text-[26px] leading-tight font-black text-ink sm:text-[36px]">{cert.clubTitle}</p>
          <div className="mx-auto my-4 flex max-w-xs items-center gap-3" aria-hidden="true">
            <span className="h-px flex-1" style={{ background: accent }} />
            <Award className="size-5" style={{ color: accent }} />
            <span className="h-px flex-1" style={{ background: accent }} />
          </div>
          <p className="text-sm text-ink-2">بدین‌وسیله تأیید می‌شود که</p>
          <h1 className="mt-2 text-[32px] leading-tight font-black sm:text-[44px]" style={{ color: primary }}>
            {cert.holderName}
          </h1>
          <p className="mx-auto mt-4 max-w-[560px] text-[15px] leading-8 text-ink-2">{bodyOf(cert, theme)}</p>
          <IndicatorList items={cert.indicators} className="mx-auto mt-6 max-w-[620px] text-start" />
          <div className="mt-8 flex flex-wrap items-end justify-between gap-6 text-start">
            <Qr cert={cert} />
            <div className="min-w-[220px] flex-1">
              <Meta cert={cert} theme={theme} />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

/** Clean and bold: coloured header band, white body, QR on the side. */
function Modern({ cert, theme }: { cert: Certificate; theme: CertificateTheme }) {
  const { primaryColor: primary, accentColor: accent } = theme;
  return (
    <div>
      <header className="flex flex-wrap items-center justify-between gap-4 px-6 py-5 text-white sm:px-10" style={{ background: primary }}>
        <Brand theme={theme} onDark />
        <div className="text-end">
          <p className="text-[12px] text-white/70">{cert.clubTitle}</p>
          <p className="text-lg font-black sm:text-2xl">{theme.heading}</p>
        </div>
      </header>
      <div className="h-1.5" style={{ background: accent }} aria-hidden="true" />
      <div className="grid gap-8 p-6 sm:p-10 md:grid-cols-[1fr_auto]">
        <div>
          <p className="text-sm text-ink-2">بدین‌وسیله تأیید می‌شود که</p>
          <h1 className="mt-2 text-[30px] leading-tight font-black sm:text-[42px]" style={{ color: primary }}>
            {cert.holderName}
          </h1>
          <p className="mt-4 max-w-[560px] text-[15px] leading-8 text-ink-2">{bodyOf(cert, theme)}</p>
          <IndicatorList items={cert.indicators} className="mt-6" />
          <hr className="my-6 border-line" />
          <Meta cert={cert} theme={theme} />
        </div>
        <div className="flex flex-col items-center justify-center gap-3 md:border-s md:border-line md:ps-8">
          <Medal slug={cert.clubSlug} accent={accent} primary={primary} />
          <Qr cert={cert} className="flex-col text-center" />
        </div>
      </div>
    </div>
  );
}

/**
 * The official certificate (board 07 «گواهی دیجیتال با هویت رسمی سکو»). Skill badges never use this template.
 * Rendered from the theme snapshotted on the certificate; older certificates (no theme) keep the classic look.
 * Prints on one landscape page.
 */
export function CertificateCard({ cert, className }: { cert: Certificate; className?: string }) {
  const theme: CertificateTheme = { ...DEFAULT_THEME, ...(cert.theme ?? {}) };
  const Layout = theme.preset === 'royal' ? Royal : theme.preset === 'modern' ? Modern : Classic;
  const style: CSSProperties = { ['--cert-primary' as string]: theme.primaryColor, ['--cert-accent' as string]: theme.accentColor };
  return (
    <article aria-label={`گواهی ${cert.code}`} data-preset={theme.preset} style={style} className={cn(SHELL, className)}>
      <Layout cert={cert} theme={theme} />
      {cert.status === 'revoked' && <RevokedStamp />}
    </article>
  );
}
