import type { ReactNode } from 'react';
import { lazyPage } from '@/pages/clubs/routes';

/** Club manager pages under /club (each its own chunk). Other nav items stay placeholders. */
export const CLUB_MANAGER_PAGES: Record<string, ReactNode> = {
  '': lazyPage(() => import('./ClubHomePage')),
  profile: lazyPage(() => import('./ClubProfilePage')),
  coaches: lazyPage(() => import('./ClubCoachesPage')),
  students: lazyPage(() => import('./ClubStudentsPage')),
  spaces: lazyPage(() => import('@/pages/spaces/owner/MySpacesPage')),
  'spaces/new': lazyPage(() => import('@/pages/spaces/owner/SpaceFormPage')),
  offers: lazyPage(() => import('@/pages/spaces/owner/OffersPage')),
  'spaces/:id': lazyPage(() => import('@/pages/spaces/owner/SpaceFormPage')),
};
