import type { ReactNode } from 'react';
import { lazyPage } from '@/pages/clubs/routes';

/** Legal entity pages under /org (each its own chunk). */
export const ORG_PAGES: Record<string, ReactNode> = {
  '': lazyPage(() => import('./OrgHomePage')),
  profile: lazyPage(() => import('./OrgReportPages').then((m) => ({ default: m.OrgProfilePage }))),
  coaches: lazyPage(() => import('./OrgReportPages').then((m) => ({ default: m.OrgCoachesPage }))),
  performance: lazyPage(() => import('./OrgReportPages').then((m) => ({ default: m.OrgPerformancePage }))),
  clubs: lazyPage(() => import('./OrgClubsPage')),
  'clubs/:id': lazyPage(() => import('./OrgClubDetailPage')),
};
