import { lazy, Suspense, type ComponentType, type ReactNode } from 'react';
import type { RouteObject } from 'react-router';
import { Skeleton } from '@/components/ui/skeleton';
import { FullPageLoader } from '@/routes/guards';

/** A code-split page element for dashboard areas (DashboardLayout has no Suspense of its own). */
export function lazyPage(load: () => Promise<{ default: ComponentType }>): ReactNode {
  const Page = lazy(load);
  return (
    <Suspense fallback={<Skeleton className="h-64 rounded-card" />}>
      <Page />
    </Suspense>
  );
}

const page = (load: () => Promise<{ default: ComponentType }>): Pick<RouteObject, 'lazy' | 'HydrateFallback'> => ({
  lazy: async () => ({ Component: (await load()).default }),
  HydrateFallback: FullPageLoader,
});

/** Public pages inside PublicLayout: club catalog, club page (board 07) and certificate verification. */
export const clubPublicRoutes: RouteObject[] = [
  { path: '/professional-clubs', ...page(() => import('./ClubsListPage')) },
  { path: '/professional-clubs/:slug', ...page(() => import('./ClubDetailPage')) },
  { path: '/verify-certificate/:code?', ...page(() => import('./VerifyCertificatePage')) },
];

/** Standalone signed-in pages (any account may join a professional club). */
export const clubAuthRoutes: RouteObject[] = [
  { path: '/professional-clubs/:slug/join', ...page(() => import('./JoinClubPage')) },
  { path: '/certificates/:code', ...page(() => import('./CertificatePage')) },
];

/** Pages every role area gets when its nav has the item (e.g. `/student/clubs`). */
export const SHARED_ROLE_PAGES: Record<string, ReactNode> = {
  clubs: lazyPage(() => import('./MyClubsPage')),
};
