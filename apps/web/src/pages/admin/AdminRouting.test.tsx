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
    expect(await screen.findByRole('heading', { level: 1, name: 'تأیید ثبت‌نام' }, { timeout: 5000 })).toBeInTheDocument();
  });

  it('keeps clearly-marked placeholders for future admin sections, including withdrawals', async () => {
    expect(NAV.super_admin.map((i) => i.to)).toEqual(
      expect.arrayContaining(['/admin/withdrawals', '/admin/clubs', '/admin/shop', '/admin/blog']),
    );
    mockApi(...adminRoutes());
    renderRoutes(routes, '/admin/withdrawals');
    expect(await screen.findByRole('heading', { level: 1, name: 'برداشت‌ها' })).toBeInTheDocument();
    expect(screen.getByText('این بخش به‌زودی آماده می‌شود')).toBeInTheDocument();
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
