import type { Role } from '@seko/shared';
import { lazy, Suspense } from 'react';
import { createBrowserRouter, Navigate, type RouteObject } from 'react-router';
import { DashboardLayout } from '@/layouts/DashboardLayout';
import { PublicLayout } from '@/layouts/PublicLayout';
import { useAuth } from '@/lib/auth';
import { homePathFor, NAV, NAV_FOOTER, ROLE_BASE } from '@/lib/nav';
import { NotFoundPage } from '@/pages/NotFoundPage';
import { ADMIN_PAGES } from '@/pages/admin/pages';
import { PlaceholderPage } from '@/pages/PlaceholderPage';
import { FullPageLoader, RedirectIfAuthed, RequireAuth, RequireRole } from './guards';

// Admin code is split into its own chunk so regular users never download it.
const AdminShell = lazy(() => import('@/pages/admin/AdminShell'));

/**
 * Real pages per role area, keyed by path relative to the role base ('' = home).
 * Add an entry here to replace a placeholder; nav items without an entry render <PlaceholderPage/>.
 */
export const ROLE_PAGES: Partial<Record<Role, Record<string, RouteObject['element']>>> = {};
ROLE_PAGES.super_admin = ADMIN_PAGES;

/** Child routes for a role area: every NAV item under the base gets a route (real page or placeholder). */
function roleChildren(role: Role): RouteObject[] {
  const base = ROLE_BASE[role];
  const pages = ROLE_PAGES[role] ?? {};
  const items = [...NAV[role], ...(NAV_FOOTER[role] ?? [])].filter((i) => i.to === base || i.to.startsWith(`${base}/`));
  const seen = new Set<string>();
  const routes: RouteObject[] = [];
  for (const item of items) {
    const rel = item.to.slice(base.length).replace(/^\//, '');
    if (seen.has(rel)) continue;
    seen.add(rel);
    const element = pages[rel] ?? <PlaceholderPage title={item.label} />;
    routes.push(rel ? { path: rel, element } : { index: true, element });
  }
  for (const [rel, element] of Object.entries(pages)) {
    if (!seen.has(rel)) routes.push(rel ? { path: rel, element } : { index: true, element });
  }
  routes.push({ path: '*', element: <PlaceholderPage title="صفحه پیدا نشد" /> });
  return routes;
}

const DASHBOARD_ROLES = ['coach', 'student', 'parent', 'club_manager', 'legal_entity'] as const;

/** `/app` → the signed-in user's home area. */
function HomeRedirect() {
  const { user } = useAuth();
  return <Navigate to={homePathFor(user)} replace />;
}

const publicPage = (path: string, title: string): RouteObject => ({ path, element: <PlaceholderPage title={title} inPublic /> });

export const routes: RouteObject[] = [
  {
    path: '/design',
    lazy: async () => ({ Component: (await import('@/pages/DesignSystemPage')).DesignSystemPage }),
    HydrateFallback: FullPageLoader,
  },
  {
    element: <PublicLayout />,
    children: [
      publicPage('/', 'سِکو'),
      publicPage('/professional-clubs', 'کلوب حرفه‌ای‌ها'),
      publicPage('/shop', 'فروشگاه'),
      publicPage('/blog', 'بلاگ'),
      publicPage('/terms', 'قوانین سایت'),
      publicPage('/privacy', 'حریم خصوصی'),
      publicPage('/faq', 'سؤالات متداول'),
      publicPage('/about', 'درباره ما'),
      publicPage('/verify-certificate', 'استعلام گواهی'),
      {
        element: <RedirectIfAuthed />,
        children: [publicPage('/login', 'ورود'), publicPage('/register', 'ثبت‌نام')],
      },
      { element: <RequireAuth />, children: [publicPage('/register/status', 'وضعیت ثبت‌نام')] },
    ],
  },
  {
    element: <RequireAuth />,
    children: [
      { path: '/app', element: <HomeRedirect /> },
      ...DASHBOARD_ROLES.map(
        (role): RouteObject => ({
          path: ROLE_BASE[role],
          element: <RequireRole role={role} />,
          children: [{ element: <DashboardLayout role={role} />, children: roleChildren(role) }],
        }),
      ),
      {
        path: ROLE_BASE.super_admin,
        element: <RequireRole role="super_admin" />,
        children: [
          {
            element: (
              <Suspense fallback={<FullPageLoader />}>
                <AdminShell />
              </Suspense>
            ),
            children: roleChildren('super_admin'),
          },
        ],
      },
    ],
  },
  { path: '*', element: <NotFoundPage /> },
];

export const createAppRouter = () => createBrowserRouter(routes);
