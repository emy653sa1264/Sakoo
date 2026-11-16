import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { PlatformReport } from '@/features/admin/platform-api';
import { downloadText } from '@/features/admin/csv';
import { calls, json, mockApi, renderRoutes } from '../test-utils';
import ReportsPage from './ReportsPage';

vi.mock('@/features/admin/csv', async (orig) => ({ ...(await orig<typeof import('@/features/admin/csv')>()), downloadText: vi.fn() }));

afterEach(() => {
  vi.unstubAllGlobals();
});

const point = (key: string, label: string, over: Partial<PlatformReport['series'][number]> = {}) => ({
  key,
  year: 1405,
  month: Number(key.slice(5)),
  label,
  registrations: 0,
  newUsers: 0,
  tuition: 0,
  shop: 0,
  topups: 0,
  withdrawalsPaid: 0,
  memberships: 0,
  certificates: 0,
  ...over,
});

const report: PlatformReport = {
  from: '2026-09-23',
  to: '2026-11-16',
  totals: {
    registrations: {
      total: 42,
      byRole: { student: 30, coach: 12 },
      byStatus: { approved: 25, pending: 10, rejected: 7 },
      byRoleStatus: { student: { approved: 20, pending: 6, rejected: 4 }, coach: { approved: 5, pending: 4, rejected: 3 } },
    },
    newUsers: 51,
    activeUsers: 318,
    tuition: { count: 40, amount: 48_600_000 },
    shop: { count: 12, amount: 3_200_000 },
    topups: { count: 9, amount: 1_500_000 },
    withdrawalsRequested: { count: 4, amount: 900_000 },
    withdrawalsPaid: { count: 3, amount: 700_000 },
    memberships: 14,
    certificates: 6,
  },
  series: [
    point('1405-07', 'مهر ۱۴۰۵', { registrations: 20, tuition: 20_000_000 }),
    point('1405-08', 'آبان ۱۴۰۵', { registrations: 22, tuition: 28_600_000 }),
  ],
};

describe('/admin/reports', () => {
  it('shows KPI totals and monthly charts for the chosen period', async () => {
    const fn = mockApi((u) => (u.pathname === '/api/v1/admin/reports' ? json(200, report) : undefined));
    renderRoutes([{ path: '/admin/reports', element: <ReportsPage /> }], '/admin/reports');
    expect(await screen.findByRole('heading', { level: 1, name: 'گزارش‌ها' })).toBeInTheDocument();
    const kpis = await screen.findByRole('region', { name: 'شاخص‌های کلیدی' });
    expect(within(kpis).getByText('۴۲')).toBeInTheDocument();
    expect(within(kpis).getByText('۳۱۸')).toBeInTheDocument();
    expect(within(kpis).getByText('۴۸٫۶')).toBeInTheDocument();
    expect(screen.getByLabelText('آبان ۱۴۰۵: ۲۲')).toBeInTheDocument();
    expect(screen.getByText('هنرجو')).toBeInTheDocument();
    expect(calls(fn)[0].url.searchParams.get('months')).toBe('6');

    await userEvent.click(screen.getByRole('radio', { name: '۱۲ ماه' }));
    await waitFor(() => expect(calls(fn).some((c) => c.url.searchParams.get('months') === '12')).toBe(true));
  });

  it('exports the monthly series as CSV', async () => {
    mockApi((u) => (u.pathname === '/api/v1/admin/reports' ? json(200, report) : undefined));
    const dl = vi.mocked(downloadText);
    renderRoutes([{ path: '/admin/reports', element: <ReportsPage /> }], '/admin/reports');
    await userEvent.click(await screen.findByRole('button', { name: /خروجی اکسل/ }));
    expect(dl).toHaveBeenCalledWith('seko-report-6m.csv', expect.stringContaining('آبان 1405,22'));
  });
});
