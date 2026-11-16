import type { ReactNode } from 'react';
import { lazyPage } from '@/pages/clubs/routes';

/** Club manager pages under /club (each its own chunk). Other nav items stay placeholders. */
export const CLUB_MANAGER_PAGES: Record<string, ReactNode> = {
  '': lazyPage(() => import('./ClubHomePage')),
  profile: lazyPage(() => import('./ClubProfilePage')),
  coaches: lazyPage(() => import('./ClubCoachesPage')),
  students: lazyPage(() => import('./ClubStudentsPage')),
};
