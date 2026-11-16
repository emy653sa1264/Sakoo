import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, within } from '@testing-library/react';
import type { Role } from '@seko/shared';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { AuthContext } from '@/lib/auth';
import { routes } from '@/routes/router';
import { fakeAuth, me, mockFetch } from '@/test/render';
import { dashboardFixture } from '@/features/coach/fixtures';

afterEach(() => vi.unstubAllGlobals());

function renderAt(path: string, role: Role) {
  const router = createMemoryRouter(routes, { initialEntries: [path] });
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <AuthContext.Provider value={fakeAuth({ user: me({ firstName: 'علی', roles: [{ role, status: 'approved' }], activeRole: role }) })}>
        <RouterProvider router={router} />
      </AuthContext.Provider>
    </QueryClientProvider>,
  );
  return router;
}

const api = () =>
  mockFetch({
    'GET /coach/dashboard': () => dashboardFixture(),
    'GET /coach/club-invites': () => [],
    'GET /notifications/unread-count': () => ({ count: 3 }),
    'GET /notifications': () => ({ items: [], total: 0, unreadCount: 0 }),
  });

describe('coach routing', () => {
  it('/coach renders the coach dashboard with the live student-request badge', async () => {
    api();
    renderAt('/coach', 'coach');
    expect(await screen.findByRole('heading', { level: 1, name: /سلام علی/ }, { timeout: 4000 })).toBeInTheDocument();
    const nav = screen.getAllByRole('navigation', { name: 'منوی اصلی' })[0];
    expect(await within(nav).findByLabelText('۳ مورد جدید')).toBeInTheDocument();
  });

  it.each<[Role, string]>([
    ['coach', '/coach/notifications'],
    ['student', '/student/notifications'],
    ['parent', '/parent/notifications'],
    ['club_manager', '/club/notifications'],
    ['legal_entity', '/org/notifications'],
    ['super_admin', '/admin/notifications'],
  ])('%s gets a notification centre at %s', async (role, path) => {
    api();
    renderAt(path, role);
    expect(await screen.findByRole('heading', { level: 1, name: 'اعلان‌ها' }, { timeout: 4000 })).toBeInTheDocument();
  });
});
