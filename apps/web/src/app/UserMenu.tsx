import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { Link } from 'react-router';
import { userShortName } from '@sakko/web-common';
import { useAuth } from '@/features/auth/useAuth';
import { cn } from '@/lib/utils';
import { FOCUS_RING } from '@/lib/ui';
import { isStaffRole } from './nav';

/** The trigger/items unmount when the menu closes: hand focus to the page content instead of letting it fall to <body>. */
const focusMain = () => document.getElementById('main')?.focus();

/** Avatar + first name button with a real ARIA menu: roving tabindex, arrows/Home/End, Esc, Tab, outside click. */
export function UserMenu() {
  const { user, logout, logoutLocally, logoutError } = useAuth();
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const wrap = useRef<HTMLDivElement>(null);
  const btn = useRef<HTMLButtonElement>(null);
  const items = useRef<(HTMLElement | null)[]>([]);

  // Opening focuses the first item; moving the active item moves focus.
  useEffect(() => {
    if (open) items.current[active]?.focus();
  }, [open, active]);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (!wrap.current?.contains(e.target as Node)) setOpen(false);
    };
    const onEsc = (e: globalThis.KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
        btn.current?.focus();
      }
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onEsc);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onEsc);
    };
  }, [open]);

  if (!user) return null;
  const staff = isStaffRole(user.role);
  const count = staff ? 1 : 3;

  const openMenu = (index = 0) => {
    setActive(index);
    setOpen(true);
  };
  const close = (restoreFocus: boolean) => {
    setOpen(false);
    if (restoreFocus) btn.current?.focus();
  };
  const onMenuKeyDown = (e: KeyboardEvent) => {
    switch (e.key) {
      case 'ArrowDown':
        e.preventDefault();
        setActive((a) => (a + 1) % count);
        break;
      case 'ArrowUp':
        e.preventDefault();
        setActive((a) => (a - 1 + count) % count);
        break;
      case 'Home':
        e.preventDefault();
        setActive(0);
        break;
      case 'End':
        e.preventDefault();
        setActive(count - 1);
        break;
      case 'Escape':
        e.preventDefault();
        close(true);
        break;
      case 'Tab':
        close(false); // focus then moves on naturally
        break;
    }
  };

  const item = cn('flex min-h-11 w-full items-center rounded-sm px-3 text-start text-sm text-foreground hover:bg-muted', FOCUS_RING);
  const itemProps = (i: number) => ({
    role: 'menuitem' as const,
    tabIndex: i === active ? 0 : -1,
    className: item,
    ref: (el: HTMLElement | null) => {
      items.current[i] = el;
    },
  });
  return (
    <div ref={wrap} className="relative">
      <button
        ref={btn}
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => (open ? close(false) : openMenu())}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown' && !open) {
            e.preventDefault();
            openMenu(0);
          } else if (e.key === 'ArrowUp' && !open) {
            e.preventDefault();
            openMenu(count - 1);
          }
        }}
        className={cn('flex min-h-11 items-center gap-2 rounded-md px-2 text-sm font-medium text-foreground', FOCUS_RING)}
      >
        <span aria-hidden className="flex size-8 items-center justify-center rounded-full bg-primary-soft font-bold text-primary-soft-foreground">
          {userShortName(user).slice(0, 1)}
        </span>
        {userShortName(user)}
      </button>
      {open ? (
        <div role="menu" aria-label="منوی کاربر" onKeyDown={onMenuKeyDown} className="absolute end-0 top-full z-10 mt-1 w-48 rounded-md border border-border bg-surface p-1 shadow-md">
          {staff ? null : (
            <>
              <Link {...itemProps(0)} to="/panel" onClick={() => {
                  setOpen(false);
                  focusMain();
                }}
              >
                پنل من
              </Link>
              <Link {...itemProps(1)} to="/profile" onClick={() => {
                  setOpen(false);
                  focusMain();
                }}
              >
                پروفایل
              </Link>
            </>
          )}
          <button
            {...itemProps(staff ? 0 : 2)}
            type="button"
            onClick={() => {
              setOpen(false);
              focusMain();
              void logout().then(focusMain);
            }}
          >
            خروج
          </button>
        </div>
      ) : null}
      {logoutError ? (
        <div role="alert" className="absolute end-0 top-full z-10 mt-1 flex w-64 flex-col gap-2 rounded-md bg-danger-soft p-2 text-sm text-danger-soft-foreground">
          <p>{logoutError}</p>
          <p>نشست روی سرور تا انقضا معتبر می‌ماند.</p>
          <button type="button" onClick={() => { logoutLocally(); focusMain(); }} className={cn('min-h-11 rounded-md border border-border bg-surface px-3 font-medium text-foreground', FOCUS_RING)}>
            خروج فقط از این دستگاه
          </button>
        </div>
      ) : null}
    </div>
  );
}
