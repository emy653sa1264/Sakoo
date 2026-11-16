import type { ReactNode } from 'react';
import { lazyPage } from '@/pages/clubs/routes';

/** Legal entity pages under /org (each its own chunk). Other nav items stay placeholders. */
export const ORG_PAGES: Record<string, ReactNode> = {
  '': lazyPage(() => import('./OrgHomePage')),
  clubs: lazyPage(() => import('./OrgClubsPage')),
  'clubs/:id': lazyPage(() => import('./OrgClubDetailPage')),
};
