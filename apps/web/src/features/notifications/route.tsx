import { lazy, Suspense } from 'react';
import { Loading } from '@/features/coach/ui';

const NotificationsPage = lazy(() => import('./NotificationsPage'));

/** Route element for `<role base>/notifications` (every role); its own chunk with a local Suspense boundary. */
export const NOTIFICATIONS_ELEMENT = (
  <Suspense fallback={<Loading />}>
    <NotificationsPage />
  </Suspense>
);
