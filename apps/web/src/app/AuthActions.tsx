import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';
import { buttonVariants } from '@/components/ui/button';
import { useAuth } from '@/features/auth/useAuth';
import { cn } from '@/lib/utils';
import { FOCUS_RING } from '@/lib/ui';
import { isStaffRole } from './nav';

function UserMenu() {
  const { user, logout } = useAuth();
  const [open, setOpen] = useState(false);
  const wrap = useRef<HTMLDivElement>(null);
  const btn = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (!wrap.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
        btn.current?.focus();
      }
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  if (!user) return null;
  const staff = isStaffRole(user.role);
  const item = cn('flex min-h-11 w-full items-center rounded-sm px-3 text-start text-sm text-foreground hover:bg-muted', FOCUS_RING);
  return (
    <div ref={wrap} className="relative">
      <button
        ref={btn}
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        className={cn('flex min-h-11 items-center gap-2 rounded-md px-2 text-sm font-medium text-foreground', FOCUS_RING)}
      >
        <span aria-hidden className="flex size-8 items-center justify-center rounded-full bg-primary-soft font-bold text-primary-soft-foreground">
          {user.firstName.slice(0, 1)}
        </span>
        {user.firstName}
      </button>
      {open ? (
        <div role="menu" aria-label="منوی کاربر" className="absolute end-0 top-full mt-1 w-48 rounded-md border border-border bg-surface p-1 shadow-md">
          {staff ? null : (
            <>
              <Link role="menuitem" to="/panel" className={item} onClick={() => setOpen(false)}>
                پنل من
              </Link>
              <Link role="menuitem" to="/profile" className={item} onClick={() => setOpen(false)}>
                پروفایل
              </Link>
            </>
          )}
          <button
            role="menuitem"
            type="button"
            className={item}
            onClick={() => {
              setOpen(false);
              void logout();
            }}
          >
            خروج
          </button>
        </div>
      ) : null}
    </div>
  );
}

export function AuthActions() {
  const { user, status } = useAuth();
  if (status === 'loading') return null;
  if (user) return <UserMenu />;
  return (
    <div className="flex items-center gap-2">
      <Link to="/login" className={buttonVariants({ variant: 'outline' })}>
        ورود
      </Link>
      <Link to="/register" className={buttonVariants()}>
        ثبت‌نام
      </Link>
    </div>
  );
}

