import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { AdminUserDetail, AdminUserRow } from '@/features/admin/platform-api';
import { calls, json, mockApi, renderRoutes } from '../test-utils';
import UsersPage from './UsersPage';
import UserDetailPage from './UserDetailPage';

afterEach(() => vi.unstubAllGlobals());

const user = (over: Partial<AdminUserRow> = {}): AdminUserRow => ({
  id: 'u1',
  mobile: '09120000401',
  name: 'علی رضایی',
  roles: [{ role: 'coach', status: 'approved' }],
  activeRole: 'coach',
  suspended: false,
  createdAt: '2026-10-01T08:00:00.000Z',
  lastLoginAt: '2026-11-15T08:00:00.000Z',
  ...over,
});

const detail = (over: Partial<AdminUserDetail> = {}): AdminUserDetail => ({
  ...user(),
  nationalId: '0499370899',
  walletBalance: 120_000,
  registrations: [{ id: 'a1', role: 'coach', status: 'approved', trackingCode: '84217', submittedAt: '2026-10-01T08:00:00.000Z' }],
  recentTransactions: [{ id: 't1', amount: 120_000, kind: 'topup', description: 'شارژ کیف پول', createdAt: '2026-11-01T08:00:00.000Z' }],
  recentOrders: [],
  ...over,
});

const routes = [
  { path: '/admin/users', element: <UsersPage /> },
  { path: '/admin/users/:id', element: <UserDetailPage /> },
];

describe('/admin/users', () => {
  it('lists users and sends search, role and status filters', async () => {
    const fn = mockApi((u) =>
      u.pathname === '/api/v1/admin/users'
        ? json(200, { items: [user(), user({ id: 'u2', name: 'سارا محمدی', mobile: '09120000402', roles: [{ role: 'student', status: 'pending' }], suspended: true })], total: 45, page: 1, limit: 20 })
        : undefined,
    );
    renderRoutes(routes, '/admin/users');
    expect(await screen.findByRole('heading', { level: 1, name: 'کاربران' })).toBeInTheDocument();
    expect(await screen.findByText('علی رضایی')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /سارا محمدی/ })).toHaveTextContent('مسدود');
    expect(screen.getByText('صفحهٔ ۱ از ۳')).toBeInTheDocument();

    await userEvent.type(screen.getByRole('searchbox', { name: 'جستجوی کاربر' }), '۰۹۱۲');
    await waitFor(() => expect(calls(fn).some((c) => c.url.searchParams.get('q') === '0912')).toBe(true), { timeout: 3000 });

    fireEvent.change(screen.getByRole('combobox', { name: 'نقش' }), { target: { value: 'coach' } });
    await waitFor(() => expect(calls(fn).some((c) => c.url.searchParams.get('role') === 'coach')).toBe(true));
    fireEvent.change(screen.getByRole('combobox', { name: 'وضعیت حساب' }), { target: { value: 'suspended' } });
    await waitFor(() => expect(calls(fn).some((c) => c.url.searchParams.get('status') === 'suspended')).toBe(true));

    await userEvent.click(screen.getByRole('button', { name: 'صفحهٔ بعد' }));
    await waitFor(() => expect(calls(fn).some((c) => c.url.searchParams.get('page') === '2')).toBe(true));
  });

  it('a row opens the user page', async () => {
    mockApi(
      (u) => (u.pathname === '/api/v1/admin/users' ? json(200, { items: [user()], total: 1, page: 1, limit: 20 }) : undefined),
      (u) => (u.pathname === '/api/v1/admin/users/u1' ? json(200, detail()) : undefined),
    );
    const { router } = renderRoutes(routes, '/admin/users');
    await userEvent.click(await screen.findByRole('link', { name: /علی رضایی/ }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/admin/users/u1'));
  });
});

describe('/admin/users/:id', () => {
  it('shows profile, roles, wallet and activity', async () => {
    mockApi((u) => (u.pathname === '/api/v1/admin/users/u1' ? json(200, detail()) : undefined));
    renderRoutes(routes, '/admin/users/u1');
    expect(await screen.findByRole('heading', { level: 1, name: 'علی رضایی' })).toBeInTheDocument();
    expect(screen.getByText('۰۴۹۹۳۷۰۸۹۹')).toBeInTheDocument();
    expect(screen.getAllByText('۱۲۰٬۰۰۰ تومان').length).toBeGreaterThan(0);
    expect(screen.getByText('کد پیگیری ۸۴۲۱۷', { exact: false })).toBeInTheDocument();
  });

  it('suspends after confirmation, with a reason', async () => {
    let suspended = false;
    const fn = mockApi((u, i) => {
      if (u.pathname !== '/api/v1/admin/users/u1/status' && u.pathname !== '/api/v1/admin/users/u1') return undefined;
      if (i.method === 'PATCH') {
        suspended = JSON.parse(String(i.body)).suspended;
        return json(200, user({ suspended }));
      }
      return json(200, detail({ suspended, ...(suspended ? { suspendReason: 'تخلف', suspendedAt: '2026-11-16T08:00:00.000Z' } : {}) }));
    });
    renderRoutes(routes, '/admin/users/u1');
    await userEvent.click(await screen.findByRole('button', { name: 'مسدود کردن حساب' }));
    const dialog = await screen.findByRole('dialog');
    await userEvent.type(within(dialog).getByLabelText('دلیل (اختیاری)'), 'تخلف');
    await userEvent.click(within(dialog).getByRole('button', { name: 'مسدود شود' }));
    await waitFor(() => expect(calls(fn, 'PATCH')[0]?.body).toEqual({ suspended: true, reason: 'تخلف' }));
    expect(await screen.findByRole('button', { name: 'فعال‌سازی دوباره' })).toBeInTheDocument();
    expect(screen.getByText(/تخلف/)).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'فعال‌سازی دوباره' }));
    await userEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'فعال شود' }));
    await waitFor(() => expect(calls(fn, 'PATCH')[1]?.body).toEqual({ suspended: false }));
  });

  it('never offers suspension for a super admin', async () => {
    mockApi((u) => (u.pathname === '/api/v1/admin/users/u1' ? json(200, detail({ roles: [{ role: 'super_admin', status: 'approved' }] })) : undefined));
    renderRoutes(routes, '/admin/users/u1');
    expect(await screen.findByRole('heading', { level: 1, name: 'علی رضایی' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'مسدود کردن حساب' })).not.toBeInTheDocument();
  });

  it('shows not found', async () => {
    mockApi();
    renderRoutes(routes, '/admin/users/zz');
    expect(await screen.findByText('یافت نشد')).toBeInTheDocument();
  });
});
