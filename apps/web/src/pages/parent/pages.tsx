import { lazy, Suspense, type ReactNode } from 'react';
import { PageFallback } from '@/pages/student/pages';

const ParentHomePage = lazy(() => import('./ParentHomePage'));
const ParentProgressPage = lazy(() => import('./ParentProgressPage'));
const ParentAttendancePage = lazy(() => import('./ParentAttendancePage'));
const ParentLinkChildPage = lazy(() => import('./ParentLinkChildPage'));

const page = (el: ReactNode) => <Suspense fallback={<PageFallback />}>{el}</Suspense>;

/**
 * Real parent pages keyed by path under /parent. payments, messages, wallet and profile stay on the placeholder
 * (commerce / notifications tracks). `attendance` and `link` are reached from the home page and child switcher.
 */
export const PARENT_PAGES: Record<string, ReactNode> = {
  '': page(<ParentHomePage />),
  progress: page(<ParentProgressPage />),
  attendance: page(<ParentAttendancePage />),
  link: page(<ParentLinkChildPage />),
};
