import { lazy, Suspense, type ReactNode } from 'react';
import { Skeleton } from '@/components/ui/skeleton';

// Each page is its own chunk.
const StudentDashboardPage = lazy(() => import('./StudentDashboardPage'));
const StudentTrainingPage = lazy(() => import('./StudentTrainingPage'));
const StudentProgressPage = lazy(() => import('./StudentProgressPage'));
const LeaguesPage = lazy(() => import('@/pages/leagues/LeaguesPage'));
const StudentBadgesPage = lazy(() => import('./StudentBadgesPage'));
const StudentAttendancePage = lazy(() => import('./StudentAttendancePage'));
const StudentLinkParentPage = lazy(() => import('./StudentLinkParentPage'));
const StudentProfilePage = lazy(() => import('./StudentProfilePage'));
const StudentPaymentsPage = lazy(() => import('./StudentPaymentsPage'));
const StudentClassesPage = lazy(() => import('./StudentClassesPage'));
const StudentCoachesPage = lazy(() => import('./StudentCoachesPage'));

/** Fallback while a lazy page chunk loads (inside the dashboard layout). */
export const PageFallback = () => (
  <div className="space-y-4" aria-busy="true">
    <Skeleton className="h-8 w-48" />
    <Skeleton className="h-40 w-full rounded-card" />
  </div>
);

const page = (el: ReactNode) => <Suspense fallback={<PageFallback />}>{el}</Suspense>;

/**
 * Real student pages keyed by path under /student (wallet comes from routes/commerce).
 * `attendance` and `link-parent` are reached from home and profile.
 */
export const STUDENT_PAGES: Record<string, ReactNode> = {
  '': page(<StudentDashboardPage />),
  training: page(<StudentTrainingPage />),
  progress: page(<StudentProgressPage />),
  badges: page(<StudentBadgesPage />),
  leagues: page(<LeaguesPage />),
  attendance: page(<StudentAttendancePage />),
  'link-parent': page(<StudentLinkParentPage />),
  profile: page(<StudentProfilePage />),
  payments: page(<StudentPaymentsPage />),
  classes: page(<StudentClassesPage />),
  coaches: page(<StudentCoachesPage />),
};
