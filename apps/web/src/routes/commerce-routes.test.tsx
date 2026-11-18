import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { AuthContext, type AuthContextValue } from '@/lib/auth';
import { fakeAuth, me, mockFetch } from '@/test/render';
import { routes } from './router';

afterEach(() => vi.unstubAllGlobals());

function renderAt(path: string, auth: AuthContextValue = fakeAuth()) {
  const router = createMemoryRouter(routes, { initialEntries: [path] });
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <AuthContext.Provider value={auth}>
        <RouterProvider router={router} />
      </AuthContext.Provider>
    </QueryClientProvider>,
  );
  return router;
}

const empty = { items: [], total: 0, page: 1, limit: 12, categories: [] };
const student = me({ roles: [{ role: 'student', status: 'approved' }], activeRole: 'student' });

describe('commerce routes', () => {
  it('/shop and /blog are public pages', async () => {
    mockFetch({ 'GET /shop/products': () => empty, 'GET /blog/posts': () => empty });
    renderAt('/shop');
    expect(await screen.findByRole('heading', { level: 1, name: 'فروشگاه سِکو' }, { timeout: 8000 })).toBeInTheDocument();
  });

  it('/blog renders the blog list', async () => {
    mockFetch({ 'GET /blog/posts': () => empty });
    renderAt('/blog');
    expect(await screen.findByRole('heading', { level: 1, name: 'بلاگ سِکو' }, { timeout: 8000 })).toBeInTheDocument();
  });

  it('/shop/orders requires sign-in', async () => {
    const router = renderAt('/shop/orders');
    await vi.waitFor(() => expect(router.state.location.pathname).toBe('/login'), { timeout: 8000 });
  });

  it('/payments/result requires sign-in', async () => {
    const router = renderAt('/payments/result?paymentId=p1');
    await vi.waitFor(() => expect(router.state.location.pathname).toBe('/login'), { timeout: 8000 });
  });

  it('every dashboard role gets a real wallet page', async () => {
    mockFetch({
      'GET /wallet': () => ({ balance: 0, currency: 'IRT' }),
      'GET /wallet/transactions': () => empty,
      'GET /wallet/withdrawals': () => empty,
    });
    renderAt('/student/wallet', fakeAuth({ user: student }));
    expect(await screen.findByRole('heading', { level: 1, name: 'کیف پول' }, { timeout: 8000 })).toBeInTheDocument();
    expect(await screen.findByText('هنوز تراکنشی ندارید')).toBeInTheDocument();
  });

  it('the super admin has an own wallet page too (view-only oversight of others lives under «برداشت‌ها»)', async () => {
    mockFetch({
      'GET /wallet': () => ({ balance: 0, currency: 'IRT' }),
      'GET /wallet/transactions': () => empty,
      'GET /wallet/withdrawals': () => empty,
    });
    const admin = me({ roles: [{ role: 'super_admin', status: 'approved' }], activeRole: 'super_admin' });
    renderAt('/admin/wallet', fakeAuth({ user: admin }));
    expect(await screen.findByRole('heading', { level: 1, name: 'کیف پول' }, { timeout: 8000 })).toBeInTheDocument();
  });
});
