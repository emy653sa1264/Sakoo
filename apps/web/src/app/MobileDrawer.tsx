import { useEffect, useRef, type KeyboardEvent, type RefObject } from 'react';
import { NavLink } from 'react-router';
import { X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { InstallPrompt } from '@/features/pwa/InstallPrompt';
import { cn } from '@/lib/utils';
import { FOCUS_RING } from '@/lib/ui';
import { AuthActions } from './AuthActions';
import { NAV_ITEMS } from './nav';

const FOCUSABLE = 'a[href], button:not([disabled]), [tabindex]:not([tabindex="-1"])';

/** Slides in from the START side (right in RTL). Focus trap, Esc closes, focus returns to the trigger. */
export function MobileDrawer({ open, onClose, returnFocusTo }: { open: boolean; onClose: () => void; returnFocusTo: RefObject<HTMLElement | null> }) {
  const panel = useRef<HTMLDivElement>(null);
  const wasOpen = useRef(false);

  useEffect(() => {
    if (open) {
      wasOpen.current = true;
      panel.current?.querySelector<HTMLElement>(FOCUSABLE)?.focus();
    } else if (wasOpen.current) {
      wasOpen.current = false;
      returnFocusTo.current?.focus();
    }
  }, [open, returnFocusTo]);

  if (!open) return null;

  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.stopPropagation();
      onClose();
      return;
    }
    if (e.key !== 'Tab') return;
    const items = Array.from(panel.current?.querySelectorAll<HTMLElement>(FOCUSABLE) ?? []);
    if (!items.length) return;
    const first = items[0];
    const last = items[items.length - 1];
    if (e.shiftKey && document.activeElement === first) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault();
      first.focus();
    }
  };

  return (
    <div className="fixed inset-0 z-50 lg:hidden" onKeyDown={onKeyDown}>
      <div data-testid="drawer-overlay" className="absolute inset-0 bg-foreground/40" onClick={onClose} />
      <div
        ref={panel}
        role="dialog"
        aria-modal="true"
        aria-label="منو"
        data-testid="drawer"
        className="absolute inset-y-0 start-0 flex w-72 max-w-[85vw] flex-col gap-4 overflow-y-auto bg-surface p-4 shadow-md"
      >
        <div className="flex items-center justify-between">
          <span className="text-xl font-bold text-primary">سکو</span>
          <Button variant="ghost" className="size-11 p-0" aria-label="بستن منو" onClick={onClose}>
            <X aria-hidden className="size-6" />
          </Button>
        </div>
        <nav aria-label="منوی موبایل">
          <ul>
            {NAV_ITEMS.map((i) => (
              <li key={i.to}>
                <NavLink
                  to={i.to}
                  end={i.to === '/'}
                  onClick={onClose}
                  className={({ isActive }) =>
                    cn(
                      'flex min-h-11 items-center rounded-sm border-s-4 px-3 text-base',
                      FOCUS_RING,
                      isActive ? 'border-primary font-semibold text-primary' : 'border-transparent text-foreground',
                    )
                  }
                >
                  {i.label}
                </NavLink>
              </li>
            ))}
          </ul>
        </nav>
        <div className="flex flex-col gap-3 border-t border-border pt-4">
          <AuthActions />
          <InstallPrompt />
        </div>
      </div>
    </div>
  );
}
