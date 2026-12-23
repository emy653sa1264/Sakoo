import { lazy, Suspense, type ReactNode } from 'react';
import { PageFallback } from '@/pages/student/pages';

const ParentHomePage = lazy(() => import('./ParentHomePage'));
const ParentProgressPage = lazy(() => import('./ParentProgressPage'));
const ParentAttendancePage = lazy(() => import('./ParentAttendancePage'));
const ParentLinkChildPage = lazy(() => import('./ParentLinkChildPage'));
const ParentPaymentsPage = lazy(() => import('./ParentPaymentsPage'));
const ParentMessagesPage = lazy(() => import('./ParentMessagesPage'));
const ParentServicesPage = lazy(() => import('./ParentServicesPage'));
const ParentConsentsPage = lazy(() => import('./ParentConsentsPage'));
const ParentProfilePage = lazy(() => import('./ParentProfilePage'));

const page = (el: ReactNode) => <Suspense fallback={<PageFallback />}>{el}</Suspense>;

/**
 * Real parent pages keyed by path under /parent. `attendance` and `link` are reached from the home page,
 * the child switcher and the profile.
 */
export const PARENT_PAGES: Record<string, ReactNode> = {
  '': page(<ParentHomePage />),
  progress: page(<ParentProgressPage />),
  attendance: page(<ParentAttendancePage />),
  link: page(<ParentLinkChildPage />),
  payments: page(<ParentPaymentsPage />),
  messages: page(<ParentMessagesPage />),
  consents: page(<ParentConsentsPage />),
  services: page(<ParentServicesPage />),
  profile: page(<ParentProfilePage />),
};
