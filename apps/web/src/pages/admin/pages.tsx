import { lazy, type ReactNode } from 'react';

// Each admin page is its own chunk; only super admins ever download them.
const AdminOverviewPage = lazy(() => import('./AdminOverviewPage'));
const RegistrationsPage = lazy(() => import('./RegistrationsPage'));

/**
 * Real admin pages keyed by path under /admin. Every other admin nav item (users, clubs, certificates,
 * shop, blog, reports, withdrawals, settings) intentionally renders the «به‌زودی» PlaceholderPage.
 */
export const ADMIN_PAGES: Record<string, ReactNode> = {
  '': <AdminOverviewPage />,
  registrations: <RegistrationsPage />,
};
