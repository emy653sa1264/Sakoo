import { fireEvent, screen, within } from '@testing-library/react';
import { routes } from '@/routes/router';
import { NAV } from '@/lib/nav';
import { AdminStats } from './components/AdminStats';
import { json, mockApi, renderRoutes, renderWithProviders, stats } from './test-utils';

afterEach(() => vi.unstubAllGlobals());

const statsRoute = (over: Record<string, unknown>) => (u: URL) =>
  u.pathname === '/api/v1/admin/registrations/stats' ? json(200, { ...stats, ...over }) : undefined;

describe('admin badges and overview copy', () => {
  it('«برداشت‌ها» carries the pending-withdrawals badge', async () => {
    expect(NAV.super_admin.find((i) => i.to === '/admin/withdrawals')?.badgeKey).toBe('pendingWithdrawals');
    mockApi(statsRoute({ pendingWithdrawals: 7 }), (u) => (u.pathname.startsWith('/api/v1/admin/') ? json(200, { items: [], total: 0, page: 1, limit: 20 }) : undefined));
    renderRoutes(routes, '/admin/users');
    const nav = await screen.findAllByRole('navigation', { name: 'منوی مدیریت' });
    // Its group is closed on another page: the header carries the count until opened.
    const group = within(nav[0]).getByRole('button', { name: /مالی/ });
    expect(await within(group).findByLabelText('۷ مورد جدید')).toBeInTheDocument();
    fireEvent.click(group);
    const link = within(nav[0]).getByRole('link', { name: /برداشت‌ها/ });
    expect(await within(link).findByLabelText('۷ مورد جدید')).toBeInTheDocument();
  });

  it('«تأییدشدهٔ امروز» never says no reviews happened while reviews exist', async () => {
    mockApi(statsRoute({ approvedToday: 3, avgReviewMinutes: 0, reviewedThisWeek: 3 }), () => json(200, { items: [], total: 0 }));
    renderWithProviders(<AdminStats />);
    const kpis = screen.getByRole('region', { name: 'آمار بررسی' });
    expect(await within(kpis).findByText('میانگین بررسی کمتر از ۱ دقیقه')).toBeInTheDocument();
    expect(within(kpis).queryByText(/هنوز بررسی‌ای/)).not.toBeInTheDocument();
  });

  it('keeps the board copy for the weekly average', async () => {
    mockApi(statsRoute({ approvedToday: 0, avgReviewMinutes: 4, reviewedThisWeek: 9 }), () => json(200, { items: [], total: 0 }));
    renderWithProviders(<AdminStats />);
    expect(await screen.findByText('میانگین بررسی ۴ دقیقه')).toBeInTheDocument();
  });
});
