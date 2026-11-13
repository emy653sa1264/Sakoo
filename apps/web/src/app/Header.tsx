import { useEffect, useRef, useState } from 'react';
import { Link, NavLink, useLocation } from 'react-router';
import { Menu } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { FOCUS_RING } from '@/lib/ui';
import { AuthActions } from './AuthActions';
import { MobileDrawer } from './MobileDrawer';
import { NAV_ITEMS, SLOGAN } from './nav';

export const SCROLL_THRESHOLD = 50;

function useScrolled(threshold = SCROLL_THRESHOLD) {
  const [scrolled, setScrolled] = useState(false);
  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > threshold);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, [threshold]);
  return scrolled;
}

export function Logo() {
  return (
    <Link to="/" aria-label="سکو، صفحهٔ اصلی" className={cn('flex flex-col rounded-sm leading-tight', FOCUS_RING)}>
      {/* Text placeholder until the user supplies the logo files; deliberately not an invented graphic. */}
      <span className="text-xl font-bold text-primary">سکو</span>
      <span className="text-[11px] text-foreground-secondary">{SLOGAN}</span>
    </Link>
  );
}

export default function Header() {
  const scrolled = useScrolled();
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const { pathname } = useLocation();

  useEffect(() => setOpen(false), [pathname]);

  return (
    <>
    <header
      data-scrolled={scrolled}
      className={cn(
        'sticky top-0 z-40 h-14 border-b border-border transition-shadow lg:h-[72px]',
        scrolled ? 'bg-surface/80 shadow-md backdrop-blur-md' : 'bg-surface',
      )}
    >
      <div className="mx-auto flex h-full max-w-6xl items-center justify-between gap-4 px-4">
        <Logo />
        <nav aria-label="منوی اصلی" className="hidden h-full lg:block">
          <ul className="flex h-full items-stretch gap-1">
            {NAV_ITEMS.map((i) => (
              <li key={i.to} className="flex">
                <NavLink
                  to={i.to}
                  end={i.to === '/'}
                  className={({ isActive }) =>
                    cn(
                      'flex items-center border-b-2 px-2 text-sm font-medium whitespace-nowrap',
                      FOCUS_RING,
                      isActive ? 'border-primary text-primary' : 'border-transparent text-foreground hover:text-primary',
                    )
                  }
                >
                  {i.label}
                </NavLink>
              </li>
            ))}
          </ul>
        </nav>
        <div className="hidden lg:block">
          <AuthActions />
        </div>
        <Button
          ref={trigger}
          variant="ghost"
          className="size-11 p-0 lg:hidden"
          aria-label="باز کردن منو"
          aria-haspopup="dialog"
          aria-expanded={open}
          onClick={() => setOpen(true)}
        >
          <Menu aria-hidden className="size-6" />
        </Button>
      </div>
    </header>
    {/* Outside the header: its backdrop-filter would otherwise become the containing block of the fixed drawer. */}
    <MobileDrawer open={open} onClose={() => setOpen(false)} returnFocusTo={trigger} />
    </>
  );
}
