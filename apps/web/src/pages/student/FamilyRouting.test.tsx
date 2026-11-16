import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { AuthContext } from '@/lib/auth';
import { routes } from '@/routes/router';
import { fakeAuth, me, mockFetch } from '@/test/render';

afterEach(() => vi.unstubAllGlobals());

function renderAt(path: string, role: 'student' | 'parent') {
  const auth = fakeAuth({ user: me({ firstName: 'سارا', lastName: 'محمدی', roles: [{ role, status: 'approved' }], activeRole: role }) });
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <AuthContext.Provider value={auth}>
        <RouterProvider router={createMemoryRouter(routes, { initialEntries: [path] })} />
      </AuthContext.Provider>
    </QueryClientProvider>,
  );
}

describe('student and parent routes', () => {
  it('/student/link-parent renders the real (lazy) page inside the dashboard layout', async () => {
    mockFetch({});
    renderAt('/student/link-parent', 'student');
    expect(await screen.findByRole('heading', { level: 1, name: 'اتصال حساب والدین' }, { timeout: 5000 })).toBeInTheDocument();
    expect(screen.getAllByRole('navigation', { name: 'منوی اصلی' }).length).toBeGreaterThan(0);
  });

  it('/parent/link renders the link-a-child page', async () => {
    mockFetch({});
    renderAt('/parent/link', 'parent');
    expect(await screen.findByRole('heading', { level: 1, name: 'افزودن فرزند' }, { timeout: 5000 })).toBeInTheDocument();
  });

  it('/student/payments stays a placeholder (commerce track)', async () => {
    mockFetch({});
    renderAt('/student/payments', 'student');
    expect(await screen.findByText('این بخش به‌زودی آماده می‌شود', {}, { timeout: 5000 })).toBeInTheDocument();
  });
});
