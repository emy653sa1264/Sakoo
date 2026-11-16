import { screen, within } from '@testing-library/react';
import { routes } from '@/routes/router';
import { NAV } from '@/lib/nav';
import { adminRoutes, mockApi, renderRoutes } from './test-utils';

beforeAll(() => {
  URL.createObjectURL ??= () => 'blob:x';
  URL.revokeObjectURL ??= () => {};
});
afterEach(() => vi.unstubAllGlobals());

describe('admin routing', () => {
  it('shows the live pending count as the sidebar badge', async () => {
    mockApi(...adminRoutes());
    renderRoutes(routes, '/admin/users');
    const nav = await screen.findAllByRole('navigation', { name: 'منوی مدیریت' });
    expect(await within(nav[0]).findByLabelText('۳۸ مورد جدید')).toBeInTheDocument();
  });

  it('renders the registration review page at /admin/registrations', async () => {
    mockApi(...adminRoutes());
    renderRoutes(routes, '/admin/registrations');
    // The page is a lazy chunk; a cold vitest transform can take longer than the default 1 s.
    expect(await screen.findByRole('heading', { level: 1, name: 'تأیید ثبت‌نام' }, { timeout: 8000 })).toBeInTheDocument();
  });

  it('has no placeholder pages left in the admin area', async () => {
    expect(NAV.super_admin.map((i) => i.to)).toEqual(
      expect.arrayContaining(['/admin/withdrawals', '/admin/clubs', '/admin/shop', '/admin/blog', '/admin/users', '/admin/reports']),
    );
    mockApi(...adminRoutes());
    renderRoutes(routes, '/admin/users');
    expect(await screen.findByRole('heading', { level: 1, name: 'کاربران' }, { timeout: 8000 })).toBeInTheDocument();
    expect(screen.queryByText('این بخش به‌زودی آماده می‌شود')).not.toBeInTheDocument();
  });

  it.each([
    ['/admin/reports', 'گزارش‌ها'],
    ['/admin/settings', 'تنظیمات'],
  ])('renders the real page at %s', async (path, title) => {
    mockApi(...adminRoutes());
    renderRoutes(routes, path);
    expect(await screen.findByRole('heading', { level: 1, name: title }, { timeout: 8000 })).toBeInTheDocument();
  });

  it.each([
    ['/admin/withdrawals', 'برداشت‌ها و کیف پول‌ها'],
    ['/admin/shop', 'فروشگاه'],
    ['/admin/blog', 'بلاگ'],
  ])('renders the real commerce page at %s', async (path, title) => {
    mockApi(...adminRoutes(), (u) => (/^\/api\/v1\/admin\/(withdrawals|shop|blog)/.test(u.pathname) ? new Response(JSON.stringify({ items: [], total: 0, page: 1, limit: 20 }), { status: 200, headers: { 'Content-Type': 'application/json' } }) : undefined));
    renderRoutes(routes, path);
    expect(await screen.findByRole('heading', { level: 1, name: title }, { timeout: 8000 })).toBeInTheDocument();
  });

  it('redirects non-admins away from /admin', async () => {
    mockApi(...adminRoutes());
    const { router } = renderRoutes(routes, '/admin/registrations', {
      id: 'u',
      mobile: '09120000002',
      roles: [{ role: 'coach', status: 'approved' }],
    });
    await vi.waitFor(() => expect(router.state.location.pathname).not.toBe('/admin/registrations'), { timeout: 5000 });
  });
});
