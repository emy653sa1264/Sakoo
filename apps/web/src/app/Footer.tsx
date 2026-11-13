import { Link } from 'react-router';
import { toJalali } from '@sakko/web-common';
import { cn } from '@/lib/utils';
import { FOCUS_RING } from '@/lib/ui';
import { filled, safeUrl, usePublicContact } from '@/features/settings/usePublicSettings';
import { LEGAL_LINKS, QUICK_LINKS } from './nav';

const linkCls = cn('inline-flex min-h-11 items-center rounded-sm text-sm text-foreground-secondary hover:underline', FOCUS_RING);
const H = 'mb-3 text-base font-semibold text-foreground';

function List({ items }: { items: { to: string; label: string }[] }) {
  return (
    <ul>
      {items.map((i) => (
        <li key={i.to}>
          <Link to={i.to} className={linkCls}>
            {i.label}
          </Link>
        </li>
      ))}
    </ul>
  );
}

const SOCIALS = [
  ['instagram', 'اینستاگرام'],
  ['telegram', 'تلگرام'],
  ['youtube', 'یوتیوب'],
  ['aparat', 'آپارات'],
] as const;

/** First 25 words of the configured intro (v1.1 08: at most 25 words). */
function introOf(text: string | null): string | null {
  if (!text) return null;
  const words = text.split(/\s+/);
  return words.length > 25 ? words.slice(0, 25).join(' ') + '…' : text;
}

export function Footer() {
  const c = usePublicContact();
  const intro = introOf(filled(c.introText));
  const socials = SOCIALS.flatMap(([k, label]) => {
    const href = safeUrl(c[k]);
    return href ? [{ k, label, href }] : [];
  });
  const phone = filled(c.phone);
  const mobile = filled(c.mobile);
  const email = filled(c.email);
  const address = filled(c.address);
  const hours = filled(c.hours);
  const inamad = safeUrl(c.inamadUrl);
  const regNo = filled(c.registrationNumber);
  const year = toJalali(new Date()).split('/')[0];

  return (
    <footer className="border-t border-border bg-muted text-foreground">
      <div data-testid="footer-columns" className="mx-auto grid max-w-6xl grid-cols-1 gap-8 px-4 py-10 md:grid-cols-4">
        <section aria-labelledby="f-brand">
          <h2 id="f-brand" className="mb-3 text-xl font-bold">
            سکو
          </h2>
          {intro ? <p className="text-sm text-foreground-secondary">{intro}</p> : null}
          {socials.length ? (
            <ul aria-label="شبکه‌های اجتماعی" className="mt-3 flex flex-wrap gap-2">
              {socials.map((s) => (
                <li key={s.k}>
                  <a href={s.href} target="_blank" rel="noopener noreferrer" className={linkCls}>
                    {s.label}
                  </a>
                </li>
              ))}
            </ul>
          ) : null}
        </section>
        <nav aria-labelledby="f-quick">
          <h2 id="f-quick" className={H}>
            دسترسی سریع
          </h2>
          <List items={QUICK_LINKS} />
        </nav>
        <nav aria-labelledby="f-legal">
          <h2 id="f-legal" className={H}>
            قوانین
          </h2>
          <List items={LEGAL_LINKS} />
        </nav>
        <section aria-labelledby="f-contact">
          <h2 id="f-contact" className={H}>
            ارتباط با ما
          </h2>
          <ul className="space-y-1 text-sm text-foreground-secondary">
            {address ? <li>{address}</li> : null}
            {phone ? (
              <li>
                <a href={`tel:${phone}`} className={linkCls}>
                  <bdi dir="ltr">{phone}</bdi>
                </a>
              </li>
            ) : null}
            {mobile ? (
              <li>
                <a href={`tel:${mobile}`} className={linkCls}>
                  <bdi dir="ltr">{mobile}</bdi>
                </a>
              </li>
            ) : null}
            {email ? (
              <li>
                <a href={`mailto:${email}`} className={linkCls}>
                  <bdi dir="ltr">{email}</bdi>
                </a>
              </li>
            ) : null}
            {hours ? <li>ساعات پاسخ‌دهی: {hours}</li> : null}
            <li>
              <Link to="/contact" className={linkCls}>
                ارتباط با ما
              </Link>
            </li>
          </ul>
        </section>
      </div>
      <div className="border-t border-border-strong">
        <div className="mx-auto flex max-w-6xl flex-col items-center gap-2 px-4 py-4 text-sm text-foreground-secondary md:flex-row md:justify-between">
          <div className="flex flex-wrap items-center gap-4">
            {inamad ? (
              <a href={inamad} target="_blank" rel="noopener noreferrer" className={linkCls}>
                نماد اعتماد الکترونیکی
              </a>
            ) : null}
            {regNo ? <span>شمارهٔ ثبت: {regNo}</span> : null}
          </div>
          <p>© {year} سکو (SAKKO) — تمامی حقوق محفوظ است.</p>
        </div>
      </div>
    </footer>
  );
}
