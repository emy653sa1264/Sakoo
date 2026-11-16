import { lazy, type ReactNode } from 'react';

// Each coach screen is its own chunk; CoachShell provides the Suspense boundary.
const CoachDashboardPage = lazy(() => import('./CoachDashboardPage'));

/** Real coach pages keyed by path under /coach. Nav items without an entry render the «به‌زودی» placeholder. */
export const COACH_PAGES: Record<string, ReactNode> = {
  '': <CoachDashboardPage />,
};
