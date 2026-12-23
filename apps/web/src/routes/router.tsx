import type { Role } from '@seko/shared';
import { lazy, Suspense } from 'react';
import { createBrowserRouter, Navigate, type RouteObject } from 'react-router';
import { DashboardLayout } from '@/layouts/DashboardLayout';
import { MemberPage, MemberShell } from '@/layouts/MemberShell';
import { PublicLayout } from '@/layouts/PublicLayout';
import { useAuth } from '@/lib/auth';
import { homePathFor, NAV, NAV_FOOTER, ROLE_BASE } from '@/lib/nav';
import { NotFoundPage } from '@/pages/NotFoundPage';
import { LandingPage } from '@/pages/public/LandingPage';
import { ADMIN_PAGES } from '@/pages/admin/pages';
import { COACH_PAGES } from '@/pages/coach/pages';
import { NOTIFICATIONS_ELEMENT } from '@/features/notifications/route';
import { PARENT_PAGES } from '@/pages/parent/pages';
import { ParentShell } from '@/pages/parent/ParentShell';
import { STUDENT_PAGES } from '@/pages/student/pages';
import { PlaceholderPage } from '@/pages/PlaceholderPage';
import { clubAuthRoutes, clubPublicRoutes, SHARED_ROLE_PAGES } from '@/pages/clubs/routes';
import { CLUB_MANAGER_PAGES } from '@/pages/club/pages';
import { ORG_PAGES } from '@/pages/org/pages';
import { SELLER_PAGES } from '@/pages/seller/pages';
import { FullPageLoader, RedirectIfAuthed, RequireAuth, RequireRole } from './guards';
import { commercePublicRoutes, commerceStandaloneRoutes, walletRolePage } from './commerce';
import { spacesPublicRoutes } from './spaces';
import { memberRoutes } from './competitions';

// Admin code is split into its own chunk so regular users never download it.
const AdminShell = lazy(() => import('@/pages/admin/AdminShell'));
const CoachShell = lazy(() => import('@/pages/coach/CoachShell'));

/**
 * Real pages per role area, keyed by path relative to the role base ('' = home).
 * Add an entry here to replace a placeholder; nav items without an entry render <PlaceholderPage/>.
 */
export const ROLE_PAGES: Partial<Record<Role, Record<string, RouteObject['element']>>> = {};
ROLE_PAGES.super_admin = ADMIN_PAGES;
ROLE_PAGES.coach = COACH_PAGES;
ROLE_PAGES.student = STUDENT_PAGES;
ROLE_PAGES.parent = PARENT_PAGES;
ROLE_PAGES.club_manager = CLUB_MANAGER_PAGES;
ROLE_PAGES.legal_entity = ORG_PAGES;
ROLE_PAGES.seller = SELLER_PAGES;
// Notification centre for every role area (role pages may override it).
for (const role of Object.keys(ROLE_BASE) as Role[]) ROLE_PAGES[role] = { notifications: NOTIFICATIONS_ELEMENT, ...ROLE_PAGES[role] };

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
    const element = pages[rel] ?? SHARED_ROLE_PAGES[rel] ?? <PlaceholderPage title={item.label} />;
    routes.push(rel ? { path: rel, element } : { index: true, element });
  }
  for (const [rel, element] of Object.entries(pages)) {
    if (!seen.has(rel)) routes.push(rel ? { path: rel, element } : { index: true, element });
  }
  routes.push({ path: '*', element: <PlaceholderPage title="صفحه پیدا نشد" /> });
  return routes;
}

const DASHBOARD_ROLES = ['coach', 'student', 'parent', 'club_manager', 'legal_entity', 'seller'] as const;
for (const r of DASHBOARD_ROLES) ROLE_PAGES[r] = { ...walletRolePage(), ...ROLE_PAGES[r] };

/** `/app` → the signed-in user's home area. */
function HomeRedirect() {
  const { user } = useAuth();
  return <Navigate to={homePathFor(user)} replace />;
}

export const routes: RouteObject[] = [
  {
    path: '/design',
    lazy: async () => ({ Component: (await import('@/pages/DesignSystemPage')).DesignSystemPage }),
    HydrateFallback: FullPageLoader,
  },
  {
    element: <PublicLayout />,
    children: [
      { path: '/', element: <LandingPage /> },
      ...clubPublicRoutes,
      ...commercePublicRoutes,
      ...spacesPublicRoutes,
      { path: '/terms', lazy: async () => ({ Component: (await import('@/pages/content/TermsPage')).default }), HydrateFallback: FullPageLoader },
      { path: '/privacy', lazy: async () => ({ Component: (await import('@/pages/content/PrivacyPage')).default }), HydrateFallback: FullPageLoader },
      { path: '/faq', lazy: async () => ({ Component: (await import('@/pages/content/FaqPage')).default }), HydrateFallback: FullPageLoader },
      { path: '/about', lazy: async () => ({ Component: (await import('@/pages/content/AboutPage')).default }), HydrateFallback: FullPageLoader },
    ],
  },
  { element: <MemberShell />, children: [{ element: <MemberPage />, children: memberRoutes }] },
  // Login and registration use the standalone AuthShell (board 03), not the site header; code-split.
  {
    element: <RedirectIfAuthed />,
    children: [{ path: '/login', lazy: async () => ({ Component: (await import('@/pages/auth/LoginPage')).LoginPage }), HydrateFallback: FullPageLoader }],
  },
  {
    path: '/register',
    lazy: async () => ({ Component: (await import('@/pages/register/RegisterPage')).RegisterPage }),
    HydrateFallback: FullPageLoader,
  },
  {
    element: <RequireAuth />,
    children: [
      {
        path: '/register/status',
        lazy: async () => ({ Component: (await import('@/pages/register/RegistrationStatusPage')).RegistrationStatusPage }),
        HydrateFallback: FullPageLoader,
      },
      {
        path: '/register/fix/:id',
        lazy: async () => ({ Component: (await import('@/pages/register/RegistrationFixPage')).RegistrationFixPage }),
        HydrateFallback: FullPageLoader,
      },
    ],
  },
  ...commerceStandaloneRoutes,
  {
    element: <RequireAuth />,
    children: [
      { path: '/app', element: <HomeRedirect /> },
      ...clubAuthRoutes,
      ...DASHBOARD_ROLES.map(
        (role): RouteObject => ({
          path: ROLE_BASE[role],
          element: <RequireRole role={role} />,
          children: [
            {
              element:
                role === 'coach' ? (
                  <Suspense fallback={<FullPageLoader />}>
                    <CoachShell />
                  </Suspense>
                ) : role === 'parent' ? (
                  <ParentShell />
                ) : (
                  <DashboardLayout role={role} />
                ),
              children: roleChildren(role),
            },
          ],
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
