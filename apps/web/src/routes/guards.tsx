import type { Role } from '@seko/shared';
import { Navigate, Outlet, useLocation } from 'react-router';
import { LogoMark } from '@/components/brand/Logo';
import { useAuth } from '@/lib/auth';
import { homePathFor } from '@/lib/nav';

/** Full-screen boot loader. */
export function FullPageLoader({ label = 'در حال بارگذاری…' }: { label?: string }) {
  return (
    <div role="status" aria-live="polite" className="grid min-h-dvh place-items-center bg-background">
      <div className="flex flex-col items-center gap-3 text-ink-2">
        <LogoMark width={56} className="animate-pulse" />
        <span className="text-caption">{label}</span>
      </div>
    </div>
  );
}

/** Signed-in users only; anonymous → `/login?next=<current path>`. */
export function RequireAuth() {
  const { status } = useAuth();
  const loc = useLocation();
  if (status === 'loading') return <FullPageLoader />;
  if (status === 'anonymous') {
    const next = encodeURIComponent(loc.pathname + loc.search);
    return <Navigate to={`/login?next=${next}`} replace />;
  }
  return <Outlet />;
}

/** Requires an *approved* entry for `role`; otherwise → `/register/status`. Place inside `RequireAuth`. */
export function RequireRole({ role }: { role: Role }) {
  const { user } = useAuth();
  const ok = user?.roles.some((r) => r.role === role && r.status === 'approved');
  if (!ok) return <Navigate to="/register/status" replace />;
  return <Outlet />;
}

/** For `/login` and `/register`: signed-in users go to their home (or `?next=`). */
export function RedirectIfAuthed() {
  const { status, user } = useAuth();
  const loc = useLocation();
  if (status === 'loading') return <FullPageLoader />;
  if (status === 'authenticated') {
    const next = new URLSearchParams(loc.search).get('next');
    const safe = next && next.startsWith('/') && !next.startsWith('//') ? next : null;
    return <Navigate to={safe ?? homePathFor(user)} replace />;
  }
  return <Outlet />;
}
