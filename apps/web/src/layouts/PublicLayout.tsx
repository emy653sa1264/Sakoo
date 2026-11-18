import { BadgeCheck, Menu } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { Link, NavLink, Outlet } from 'react-router';
import { Logo } from '@/components/brand/Logo';
import { Button } from '@/components/ui/button';
import { Sheet, SheetContent, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { useAuth } from '@/lib/auth';
import { homePathFor, PUBLIC_NAV } from '@/lib/nav';
import { cn } from '@/lib/utils';

const FOOTER_COLUMNS: { title: string; links: { to: string; label: string }[] }[] = [
  {
    title: 'سکو',
    links: [
      { to: '/about', label: 'درباره ما' },
      { to: '/professional-clubs', label: 'کلوب حرفه‌ای‌ها' },
      { to: '/shop', label: 'فروشگاه' },
      { to: '/blog', label: 'بلاگ' },
    ],
  },
  {
    title: 'پشتیبانی',
    links: [
      { to: '/terms', label: 'قوانین سایت' },
      { to: '/privacy', label: 'حریم خصوصی' },
      { to: '/verify-certificate', label: 'استعلام گواهی' },
      { to: '/faq', label: 'سؤالات متداول' },
    ],
  },
];

function AccountActions({ onNavigate, stacked = false }: { onNavigate?: () => void; stacked?: boolean }) {
  const { status, user } = useAuth();
  return (
    <div className={cn('flex items-center gap-2', stacked && 'flex-col items-stretch')}>
      <Button asChild variant="outline" size={stacked ? 'default' : 'sm'} className={cn(!stacked && 'h-10')}>
        <Link to="/verify-certificate" onClick={onNavigate}>
          <BadgeCheck data-icon="inline-start" aria-hidden="true" />
          استعلام گواهی
        </Link>
      </Button>
      {status === 'authenticated' ? (
        <Button asChild size={stacked ? 'default' : 'sm'} className={cn(!stacked && 'h-10 px-5')}>
          <Link to={homePathFor(user)} onClick={onNavigate}>
            پنل من
          </Link>
        </Button>
      ) : (
        <>
          <Button asChild variant="ghost" size={stacked ? 'default' : 'sm'} className={cn(!stacked && 'h-10')}>
            <Link to="/login" onClick={onNavigate}>
              ورود
            </Link>
          </Button>
          <Button asChild size={stacked ? 'default' : 'sm'} className={cn(!stacked && 'h-10 px-5')}>
            <Link to="/register" onClick={onNavigate}>
              ثبت‌نام
            </Link>
          </Button>
        </>
      )}
    </div>
  );
}

/** Public site shell: header + footer (board 02). */
export function PublicLayout({ children }: { children?: ReactNode }) {
  const [open, setOpen] = useState(false);
  const { status, user } = useAuth();
  const signedIn = status === 'authenticated';
  return (
    <div className="flex min-h-dvh flex-col bg-white">
      <header className="sticky top-0 z-40 border-b border-line bg-white/95 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-[1200px] items-center gap-8 px-4 sm:px-6">
          <Link to="/" aria-label="سِکو، صفحهٔ اصلی">
            <Logo size="sm" />
          </Link>
          <nav aria-label="منوی سایت" className="hidden flex-1 lg:block">
            <ul className="flex items-center gap-7">
              {PUBLIC_NAV.map((l) => (
                <li key={l.to}>
                  <NavLink
                    to={l.to}
                    end={l.to === '/'}
                    className={({ isActive }) =>
                      cn('text-sm font-medium transition-colors hover:text-primary', isActive ? 'text-ink font-bold' : 'text-ink-2')
                    }
                  >
                    {l.label}
                    {l.soon ? <span className="ms-1.5 rounded-full bg-saffron-50 px-2 py-0.5 text-[10px] font-bold text-[#9A6A00]">به‌زودی</span> : null}
                  </NavLink>
                </li>
              ))}
            </ul>
          </nav>
          <div className="ms-auto hidden lg:block">
            <AccountActions />
          </div>
          <div className="ms-auto flex items-center gap-2 lg:hidden">
            <Button asChild size="sm" className="h-10 px-4">
              {signedIn ? <Link to={homePathFor(user)}>پنل من</Link> : <Link to="/register">ثبت‌نام</Link>}
            </Button>
            <button
              type="button"
              onClick={() => setOpen(true)}
              className="grid size-11 place-items-center rounded-control text-ink"
              aria-label="باز کردن منو"
            >
              <Menu className="size-6" aria-hidden="true" />
            </button>
          </div>
        </div>
      </header>

      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent side="right" className="w-[300px] max-w-[85vw] p-0">
          <SheetHeader className="border-b border-line p-4">
            <SheetTitle className="text-start">
              <Logo size="sm" />
            </SheetTitle>
          </SheetHeader>
          <nav aria-label="منوی سایت" className="px-3">
            <ul className="flex flex-col gap-1">
              {PUBLIC_NAV.map((l) => (
                <li key={l.to}>
                  <NavLink
                    to={l.to}
                    end={l.to === '/'}
                    onClick={() => setOpen(false)}
                    className={({ isActive }) =>
                      cn('flex h-12 items-center rounded-control px-4 text-base', isActive ? 'bg-primary-50 font-bold text-primary' : 'text-ink')
                    }
                  >
                    {l.label}
                    {l.soon ? <span className="ms-1.5 rounded-full bg-saffron-50 px-2 py-0.5 text-[10px] font-bold text-[#9A6A00]">به‌زودی</span> : null}
                  </NavLink>
                </li>
              ))}
            </ul>
          </nav>
          <div className="mt-auto border-t border-line p-4">
            <AccountActions stacked onNavigate={() => setOpen(false)} />
          </div>
        </SheetContent>
      </Sheet>

      <main className="flex-1">{children ?? <Outlet />}</main>

      <footer className="border-t border-line bg-surface">
        <div className="mx-auto grid max-w-[1200px] gap-10 px-4 py-12 sm:px-6 md:grid-cols-[1.4fr_1fr_1fr_1fr]">
          <div>
            <Logo size="sm" />
            <p className="mt-4 max-w-xs text-sm leading-7 text-ink-2">
              پلتفرم مدیریت ورزشی و ثبت دستاورد حرفه‌ای برای مربیان، هنرجویان، باشگاه‌ها و خانواده‌ها.
            </p>
          </div>
          {FOOTER_COLUMNS.map((col) => (
            <div key={col.title}>
              <h2 className="text-sm font-bold text-ink">{col.title}</h2>
              <ul className="mt-4 space-y-3">
                {col.links.map((l) => (
                  <li key={l.to}>
                    <Link to={l.to} className="text-sm text-ink-2 hover:text-primary">
                      {l.label}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          ))}
          <div>
            <h2 className="text-sm font-bold text-ink">تماس</h2>
            <ul className="mt-4 space-y-3 text-sm text-ink-2">
              <li>شیراز، بلوار چمران</li>
              <li dir="ltr" className="text-end">
                ۰۷۱-۳۶۲۰۰۰۰۰
              </li>
              <li dir="ltr" className="text-end">
                info@seko.ir
              </li>
            </ul>
          </div>
        </div>
        <div className="border-t border-line">
          <div className="mx-auto flex max-w-[1200px] flex-col gap-2 px-4 py-5 text-xs text-ink-2 sm:flex-row sm:items-center sm:justify-between sm:px-6">
            <span>© ۱۴۰۵ سکو. همهٔ حقوق محفوظ است.</span>
            <span>نصب نسخهٔ اپلیکیشن (PWA) روی موبایل</span>
          </div>
        </div>
      </footer>
    </div>
  );
}
