import { lazy, Suspense } from 'react';
import { Outlet } from 'react-router';
import { useAuth } from '@/lib/auth';
import { ParentShell } from '@/pages/parent/ParentShell';
import { FullPageLoader } from '@/routes/guards';
import { DashboardLayout } from './DashboardLayout';
import { PublicLayout } from './PublicLayout';

const AdminShell = lazy(() => import('@/pages/admin/AdminShell'));
const CoachShell = lazy(() => import('@/pages/coach/CoachShell'));

function useMemberRole() {
  const { user } = useAuth();
  const approved = (user?.roles ?? []).filter((r) => r.status === 'approved').map((r) => r.role);
  return user?.activeRole && approved.includes(user.activeRole) ? user.activeRole : approved[0];
}

/** These pages bring their own side padding for the public site; inside a member's shell that would double. */
export function MemberPage() {
  return useMemberRole() ? <div className="-mx-4 sm:-mx-6 lg:-mx-9 lg:-my-8"><Outlet /></div> : <Outlet />;
}

/** Pages shared by all roles: members keep their own menu and bottom tabs, visitors get the public site. */
export function MemberShell() {
  const { status } = useAuth();
  const role = useMemberRole();
  if (status === 'loading') return <FullPageLoader />;
  if (!role) return <PublicLayout />;
  if (role === 'parent') return <ParentShell />;
  if (role === 'super_admin' || role === 'coach') {
    return <Suspense fallback={<FullPageLoader />}>{role === 'coach' ? <CoachShell /> : <AdminShell />}</Suspense>;
  }
  return <DashboardLayout role={role} />;
}
