import { useEffect, useState } from 'react';
import { NavLink, Outlet } from 'react-router';
import { toJalali } from '@sakko/web-common';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { apiClient } from '@/api/client';
import { useAuth } from '@/features/auth/useAuth';
import { navFor } from './nav';

type HealthState = 'loading' | 'ok' | 'degraded' | 'error';

const LABEL: Record<HealthState, string> = {
  loading: 'در حال بررسی…',
  ok: 'سالم',
  degraded: 'ناقص',
  error: 'خطا در ارتباط با سرور',
};
const VARIANT = {
  loading: 'muted',
  ok: 'success',
  degraded: 'warning',
  error: 'danger',
} as const;

export function HealthBadge() {
  const [state, setState] = useState<HealthState>('loading');

  useEffect(() => {
    let live = true;
    apiClient.health
      .getHealth()
      .then((h) => live && setState(h.status))
      .catch(() => live && setState('error'));
    return () => {
      live = false;
    };
  }, []);

  return (
    <Badge role="status" data-state={state} variant={VARIANT[state]}>
      {LABEL[state]}
    </Badge>
  );
}

/** Protected shell: start-side sidebar (right in RTL) filtered by role. The server stays authoritative. */
export default function Layout() {
  const { user, logout, logoutLocally, logoutError } = useAuth();
  const items = user ? navFor(user.role) : [];
  return (
    <div className="flex min-h-screen">
      <aside className="w-56 shrink-0 border-e border-border bg-muted p-4">
        <div className="mb-4 font-bold">سکو</div>
        <nav aria-label="منوی اصلی" className="flex flex-col gap-1">
          {items.map(({ key, to, label, icon: Icon }) => (
            <NavLink
              key={key}
              to={to}
              end={to === '/'}
              className={({ isActive }) =>
                `flex items-center gap-2 rounded-md px-3 py-2 text-sm focus-visible:outline-solid focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary ${
                  isActive ? 'bg-primary-soft font-medium text-primary-soft-foreground' : 'text-foreground hover:bg-surface'
                }`
              }
            >
              <Icon className="size-4" />
              {label}
            </NavLink>
          ))}
        </nav>
      </aside>
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-6 py-3">
          <h1 className="text-lg font-bold">پنل مدیریت</h1>
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <bdi dir="ltr">{toJalali(new Date())}</bdi>
            <span>وضعیت سرور:</span>
            <HealthBadge />
            <Button variant="ghost" size="sm" onClick={() => void logout()}>
              خروج
            </Button>
            {logoutError ? (
              <span role="alert" className="flex flex-wrap items-center gap-2 text-danger">
                {logoutError} نشست روی سرور تا انقضا معتبر می‌ماند.
                <Button variant="outline" size="sm" onClick={logoutLocally}>
                  خروج فقط از این دستگاه
                </Button>
              </span>
            ) : null}
          </div>
        </header>
        <main className="min-w-0 p-6">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
