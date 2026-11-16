import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render } from '@testing-library/react';
import type { ReactNode } from 'react';
import { createMemoryRouter, RouterProvider, type RouteObject } from 'react-router';
import type { Me } from '@/lib/api';
import { AuthContext, type AuthContextValue } from '@/lib/auth';
import type { RegistrationDetail, RegistrationList, RegistrationRow, RegistrationStats } from '@/features/admin/types';

export const admin: Me = { id: 'adm', mobile: '09120000000', firstName: 'مدیر', roles: [{ role: 'super_admin', status: 'approved' }], activeRole: 'super_admin' };

export function authValue(user: Me | null = admin): AuthContextValue {
  const no = () => Promise.reject(new Error('not in test'));
  return {
    status: user ? 'authenticated' : 'anonymous',
    user,
    login: no,
    loginWithOtp: no,
    acceptSession: () => user!,
    logout: () => Promise.resolve(),
    refreshMe: () => Promise.resolve(user),
    setActiveRole: no,
  };
}

export const json = (status: number, body?: unknown) =>
  new Response(body === undefined ? null : JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

export type Route = (url: URL, init: RequestInit) => Response | undefined;

/** Stubs fetch with a list of handlers (first non-undefined wins; unmatched → 404). */
export function mockApi(...handlers: Route[]) {
  const fn = vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(String(input), 'http://localhost');
    for (const h of handlers) {
      const r = h(url, init ?? {});
      if (r) return Promise.resolve(r);
    }
    return Promise.resolve(json(404, { code: 'NOT_FOUND', message: 'یافت نشد' }));
  });
  vi.stubGlobal('fetch', fn);
  return fn;
}

export const calls = (fn: ReturnType<typeof mockApi>, method = 'GET') =>
  fn.mock.calls
    .filter(([, init]) => (init?.method ?? 'GET') === method)
    .map(([u, init]) => ({ url: new URL(String(u), 'http://localhost'), body: init?.body ? JSON.parse(String(init.body)) : undefined }));

export const stats: RegistrationStats = {
  pending: 38,
  pendingOver48h: 6,
  approvedToday: 21,
  avgReviewMinutes: 4,
  awaitingCorrection: 12,
  unreadableDocs: 8,
  byRoleThisWeek: { student: 184, parent: 96, coach: 42, club_manager: 11, seller: 0, legal_entity: 3 },
};

export const row = (over: Partial<RegistrationRow> = {}): RegistrationRow => ({
  id: 'a1',
  name: 'علی رضایی',
  trackingCode: '84217',
  role: 'coach',
  city: 'شیراز',
  docsRequired: 2,
  docsProvided: 2,
  waitingHours: 52,
  status: 'pending',
  ...over,
});

export const list = (items: RegistrationRow[] = [row(), row({ id: 'a2', name: 'باشگاه آرین', trackingCode: '84209', role: 'club_manager', city: 'اصفهان', waitingHours: 31 })]): RegistrationList => ({
  items,
  total: items.length,
  counts: { pending: 38, correction_required: 12, approved: 1204, rejected: 87 },
});

export const detail = (over: Partial<RegistrationDetail> = {}): RegistrationDetail => ({
  id: 'a1',
  role: 'coach',
  status: 'pending',
  trackingCode: '84217',
  data: {
    firstName: 'علی',
    lastName: 'رضایی',
    nationalId: '2280194767',
    photoFileId: 'f-photo',
    certificateFileId: 'f-cert',
  },
  items: [
    { key: 'personal', status: 'pending' },
    { key: 'photo', status: 'pending' },
    { key: 'certificate', status: 'pending' },
  ],
  history: [],
  submittedAt: '2026-11-14T06:42:00.000Z',
  mobile: '09120000001',
  provinceName: 'فارس',
  cityName: 'شیراز',
  disciplineNames: ['تکواندو', 'ووشو'],
  files: [
    { id: 'f-photo', kind: 'photo', mime: 'image/jpeg', size: 120_000, originalName: 'photo.jpg' },
    { id: 'f-cert', kind: 'document', mime: 'application/pdf', size: 820_000, originalName: 'cert.pdf' },
  ],
  ...over,
});

/** Default handlers for the admin screens. */
export const adminRoutes = (opts: { list?: RegistrationList; detail?: RegistrationDetail } = {}): Route[] => [
  (u) => (u.pathname === '/api/v1/admin/registrations/stats' ? json(200, stats) : undefined),
  (u, i) => (u.pathname === '/api/v1/admin/registrations' && (i.method ?? 'GET') === 'GET' ? json(200, opts.list ?? list()) : undefined),
  (u, i) =>
    /^\/api\/v1\/admin\/registrations\/[^/]+$/.test(u.pathname) && (i.method ?? 'GET') === 'GET'
      ? json(200, { ...(opts.detail ?? detail()), id: u.pathname.split('/').pop() })
      : undefined,
  (u) => (u.pathname === '/api/v1/reference/provinces' ? json(200, [{ id: 'fars', name: 'فارس' }, { id: 'tehran', name: 'تهران' }]) : undefined),
  (u) => (u.pathname === '/api/v1/reference/disciplines' ? json(200, [{ id: 'taekwondo', name: 'تکواندو' }]) : undefined),
  (u) => (u.pathname.startsWith('/api/v1/files/') ? new Response('x', { status: 200, headers: { 'Content-Type': 'image/jpeg' } }) : undefined),
];

export function renderRoutes(routes: RouteObject[], path: string, user: Me | null = admin) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  const router = createMemoryRouter(routes, { initialEntries: [path] });
  const utils = render(
    <AuthContext.Provider value={authValue(user)}>
      <QueryClientProvider client={client}>
        <RouterProvider router={router} />
      </QueryClientProvider>
    </AuthContext.Provider>,
  );
  return { ...utils, router, client };
}

export function renderWithProviders(ui: ReactNode, path = '/') {
  return renderRoutes([{ path: '*', element: ui }], path);
}
