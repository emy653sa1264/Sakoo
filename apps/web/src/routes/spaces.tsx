import type { ComponentType } from 'react';
import type { RouteObject } from 'react-router';
import { FullPageLoader } from './guards';

const page = (path: string, load: () => Promise<{ default: ComponentType }>): RouteObject => ({
  path,
  lazy: async () => ({ Component: (await load()).default }),
  HydrateFallback: FullPageLoader,
});

/** Public training-space marketplace, mounted inside PublicLayout. */
export const spacesPublicRoutes: RouteObject[] = [
  page('/spaces', () => import('@/pages/spaces/SpacesPage')),
  page('/spaces/:id', () => import('@/pages/spaces/SpaceDetailPage')),
];
