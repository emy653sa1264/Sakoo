import { useQuery } from '@tanstack/react-query';
import { Suspense } from 'react';
import { Outlet } from 'react-router';
import { DashboardLayout } from '@/layouts/DashboardLayout';
import { coachKeys, fetchDashboard } from '@/features/coach/api';
import { Loading } from '@/features/coach/ui';
import { useUnreadMessages } from '@/features/messages/api';

/** Lazy coach area: DashboardLayout with live sidebar counts; page chunks suspend inside the content area. */
export default function CoachShell() {
  const dash = useQuery({ queryKey: coachKeys.dashboard(), queryFn: fetchDashboard, staleTime: 60_000 });
  const unread = useUnreadMessages();
  return (
    <DashboardLayout role="coach" badges={{ studentRequests: dash.data?.badges.studentRequests, unreadMessages: unread.data }}>
      <Suspense fallback={<Loading />}>
        <Outlet />
      </Suspense>
    </DashboardLayout>
  );
}
