import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { AuthContext, type AuthContextValue } from '@/lib/auth';
import { fakeAuth, me, mockFetch } from '@/test/render';
import { routes } from './router';

afterEach(() => vi.unstubAllGlobals());

function renderAt(path: string, auth: AuthContextValue = fakeAuth()) {
  const router = createMemoryRouter(routes, { initialEntries: [path] });
  const view = render(
    <QueryClientProvider client={new QueryClient()}>
      <AuthContext.Provider value={auth}>
        <RouterProvider router={router} />
      </AuthContext.Provider>
    </QueryClientProvider>,
  );
  return Object.assign(router, { view });
}

describe('public and auth routes', () => {
  it('/ renders the landing page inside the public layout', async () => {
    renderAt('/');
    expect(await screen.findByRole('heading', { level: 1, name: 'تمرین، حضور و پیشرفت همه در یک سِکو' })).toBeInTheDocument();
    expect(screen.getAllByRole('navigation', { name: 'منوی سایت' }).length).toBeGreaterThan(0);
  });

  it('/login renders the login page for visitors', async () => {
    renderAt('/login');
    expect(await screen.findByRole('heading', { name: 'خوش برگشتید' })).toBeInTheDocument();
  });

  it('/register shows account creation to visitors and the wizard to signed-in users', async () => {
    renderAt('/register?role=student');
    expect(await screen.findByRole('heading', { name: 'به سِکو خوش آمدید' })).toBeInTheDocument();
  });

  it('/register shows the role wizard to a signed-in user without roles', async () => {
    mockFetch({});
    renderAt('/register', fakeAuth({ user: me() }));
    expect(await screen.findByRole('heading', { name: 'با چه نقشی وارد می‌شوید؟' })).toBeInTheDocument();
  });

  it('/competitions keeps the member menu for members and the public site for visitors', async () => {
    mockFetch({});
    const { unmount } = renderAt('/competitions').view;
    expect(await screen.findByRole('heading', { level: 1 })).toBeInTheDocument();
    expect(screen.getAllByRole('navigation', { name: 'منوی سایت' }).length).toBeGreaterThan(0);
    unmount();
    renderAt('/competitions', fakeAuth({ user: me({ roles: [{ role: 'student', status: 'approved' }] }) }));
    expect(await screen.findByRole('heading', { level: 1 })).toBeInTheDocument();
    expect(screen.queryByRole('navigation', { name: 'منوی سایت' })).not.toBeInTheDocument();
    expect(screen.getAllByRole('navigation', { name: 'منوی اصلی' }).length).toBeGreaterThan(0);
  });

  it('/register/status requires sign-in', async () => {
    const router = renderAt('/register/status');
    await vi.waitFor(() => expect(router.state.location.pathname).toBe('/login'));
    expect(router.state.location.search).toBe('?next=%2Fregister%2Fstatus');
  });
});
