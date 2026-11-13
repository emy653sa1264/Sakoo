import type { ReactNode } from 'react';
import { Navigate, Outlet, useLocation } from 'react-router';
import { ErrorState, Forbidden } from '@sakko/web-common';
import { Button } from '@/components/ui/button';
import { canSee, isAdminRole, type SectionKey } from '@/app/nav';
import { safeNext } from './safe-next';
import { useAuth } from './useAuth';

/** Unauthenticated -> /login?next=<current path>. Waits for session restore first. */
export function RequireAuth({ children }: { children?: ReactNode }) {
  const { user, status, retry } = useAuth();
  const loc = useLocation();
  if (status === 'loading') return <p role="status" className="p-6 text-sm text-foreground-secondary">در حال بارگذاری…</p>;
  if (status === 'error') return <ErrorState onRetry={retry} />;
  if (!user) {
    const next = encodeURIComponent(safeNext(loc.pathname + loc.search + loc.hash));
    return <Navigate to={`/login?next=${next}`} replace />;
  }
  return children ?? <Outlet />;
}

/** End users (any non-staff role) must not use the admin panel. */
export function RequireStaff({ children }: { children?: ReactNode }) {
  const { user, logout } = useAuth();
  if (!user || !isAdminRole(user.role)) {
    return (
      <div className="mx-auto flex max-w-md flex-col items-center gap-4 p-6">
        <Forbidden />
        <Button variant="outline" onClick={() => void logout()}>
          خروج
        </Button>
      </div>
    );
  }
  return children ?? <Outlet />;
}

/** UI convenience only; the server decides. */
export function RequireRole({ section, children }: { section: SectionKey; children: ReactNode }) {
  const { user } = useAuth();
  if (!user || !canSee(user.role, section)) return <Forbidden />;
  return children;
}
