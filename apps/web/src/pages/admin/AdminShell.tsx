import { useQuery } from '@tanstack/react-query';
import { Loader2 } from 'lucide-react';
import { Suspense } from 'react';
import { Outlet } from 'react-router';
import { AdminLayout } from '@/layouts/AdminLayout';
import { adminKeys, fetchStats } from '@/features/admin/api';
import { fetchAdminSpaces, spaceKeys } from '@/features/spaces/api';

/** Lazy-loaded admin area: AdminLayout with live sidebar counts; page chunks suspend inside the content area. */
export default function AdminShell() {
  const stats = useQuery({ queryKey: adminKeys.stats(), queryFn: fetchStats, refetchInterval: 60_000 });
  const spaces = useQuery({ queryKey: spaceKeys.admin('pending', ''), queryFn: () => fetchAdminSpaces('pending'), refetchInterval: 60_000 });
  return (
    <AdminLayout badges={{ pendingRegistrations: stats.data?.pending, pendingWithdrawals: stats.data?.pendingWithdrawals, pendingSpaces: spaces.data?.pendingCount }}>
      <Suspense
        fallback={
          <div className="grid min-h-[50vh] place-items-center text-primary" role="status" aria-label="در حال بارگذاری">
            <Loader2 className="size-7 animate-spin" aria-hidden="true" />
          </div>
        }
      >
        <Outlet />
      </Suspense>
    </AdminLayout>
  );
}
