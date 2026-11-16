import { lazy, type ReactNode } from 'react';

// Each admin page is its own chunk; only super admins ever download them.
const AdminOverviewPage = lazy(() => import('./AdminOverviewPage'));
const RegistrationsPage = lazy(() => import('./RegistrationsPage'));
const WithdrawalsAdminPage = lazy(() => import('./commerce/WithdrawalsAdminPage'));
const ShopAdminPage = lazy(() => import('./commerce/ShopAdminPage'));
const BlogAdminPage = lazy(() => import('./commerce/BlogAdminPage'));

/**
 * Real admin pages keyed by path under /admin. Every other admin nav item (users, clubs, certificates,
 * reports, settings) intentionally renders the «به‌زودی» PlaceholderPage.
 */
export const ADMIN_PAGES: Record<string, ReactNode> = {
  '': <AdminOverviewPage />,
  registrations: <RegistrationsPage />,
  withdrawals: <WithdrawalsAdminPage />,
  shop: <ShopAdminPage />,
  blog: <BlogAdminPage />,
};
