import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { mockFetch, renderPage } from '@/test/render';
import FinancialAnalyticsPage from './FinancialAnalyticsPage';
import MarketingAnalyticsPage from './MarketingAnalyticsPage';

afterEach(() => vi.unstubAllGlobals());

const financial = {
  range: { from: '2026-10-10', to: '2026-10-12', granularity: 'day' },
  kpis: { bookings: 5, grossRevenue: 1_590_000, refunds: 300_000, netRevenue: 1_290_000, platformCommission: 129_000, ownerPayoutsSettled: 270_000, ownerPayoutsPending: 891_000, clubDiscount: 60_000, couponDiscount: 50_000, discountCost: 110_000, netPlatformRevenue: 79_000 },
  series: [{ key: '2026-10-10', label: '۱۸ مهر', bookings: 1, gross: 300_000, refunds: 0, commission: 30_000 }],
  topSpaces: [{ spaceId: 's1', name: 'سالن تاتامی', ownerName: 'باشگاه آرین', bookings: 4, gross: 1_140_000, commission: 84_000 }],
  topOwners: [{ ownerId: 'o1', name: 'باشگاه آرین', bookings: 4, gross: 1_140_000, commission: 84_000, ownerAmount: 756_000 }],
};
const marketing = {
  range: financial.range,
  coupons: { redemptions: 1, discount: 50_000, revenueImpact: 450_000, bookingsWithCoupon: 1, bookingsCouponDiscount: 50_000, items: [{ couponId: 'k1', code: 'SEKO10', campaignName: 'پاییزی', status: 'active', redemptions: 1, discount: 50_000, revenueImpact: 450_000, usedCount: 1, usageLimit: 10, usageRate: 0.1 }] },
  offers: { published: 3, booked: 1, bookedRate: 1 / 3, byStatus: { booked: 1 }, bookings: 1, discountGiven: 60_000, revenue: 240_000 },
  conversion: { holds: 6, paid: 5, rate: 5 / 6, unpaid: 1 },
  customers: { newCustomers: 3, repeatCustomers: 1, newBookings: 3, repeatBookings: 2 },
  bySport: [{ id: 'taekwondo', name: 'تکواندو', bookings: 4, revenue: 840_000 }],
  byCity: [{ id: 'fars-shiraz', name: 'شیراز', bookings: 4, revenue: 840_000 }],
  byHour: Array.from({ length: 24 }, (_, hour) => ({ hour, bookings: hour === 18 ? 2 : 0, revenue: 0 })),
};
const reference = {
  'GET /reference/disciplines': () => [{ id: 'taekwondo', name: 'تکواندو' }],
  'GET /reference/provinces': () => [{ id: 'fars', name: 'فارس' }],
  'GET /reference/provinces/fars/cities': () => [{ id: 'fars-shiraz', name: 'شیراز' }],
};

describe('FinancialAnalyticsPage', () => {
  it('shows KPIs and tables, and refetches with the chosen filters', async () => {
    const fetch = mockFetch({ ...reference, 'GET /admin/analytics/financial': () => financial });
    renderPage(<FinancialAnalyticsPage />, { path: '/admin/analytics/financial' });
    expect(await screen.findByText('۱٬۵۹۰٬۰۰۰ تومان')).toBeInTheDocument();
    expect(screen.getByText('۱۲۹٬۰۰۰ تومان')).toBeInTheDocument();
    expect(screen.getByText('سالن تاتامی')).toBeInTheDocument();
    await userEvent.selectOptions(await screen.findByLabelText('وضعیت رزرو'), 'cancelled');
    await userEvent.selectOptions(screen.getByLabelText('رشته'), 'taekwondo');
    await waitFor(() => {
      const last = new URL(String(fetch.mock.calls.filter(([u]) => String(u).includes('/analytics/financial')).at(-1)![0]), 'http://x');
      expect(last.searchParams.get('status')).toBe('cancelled');
      expect(last.searchParams.get('sportId')).toBe('taekwondo');
    });
  });

  it('shows the empty state when nothing was booked', async () => {
    mockFetch({ ...reference, 'GET /admin/analytics/financial': () => ({ ...financial, kpis: { ...financial.kpis, bookings: 0, grossRevenue: 0 }, series: [], topSpaces: [], topOwners: [] }) });
    renderPage(<FinancialAnalyticsPage />, { path: '/admin/analytics/financial' });
    expect(await screen.findByText('برای این فیلترها داده‌ای ثبت نشده است.')).toBeInTheDocument();
  });

  it('shows a loading skeleton first', () => {
    mockFetch({ ...reference, 'GET /admin/analytics/financial': () => new Promise(() => undefined) as never });
    renderPage(<FinancialAnalyticsPage />, { path: '/admin/analytics/financial' });
    expect(document.querySelector('[aria-busy="true"]')).not.toBeNull();
  });

  it('export buttons download the xlsx and pdf with the current filters', async () => {
    const fetch = mockFetch({
      ...reference,
      'GET /admin/analytics/financial': () => financial,
      'GET /admin/analytics/financial/export.xlsx': () => new Response(new Blob(['x']), { status: 200, headers: { 'Content-Disposition': 'attachment; filename="seko-financial-a.xlsx"' } }),
      'GET /admin/analytics/financial/export.pdf': () => new Response(new Blob(['%PDF']), { status: 200 }),
    });
    const create = vi.fn(() => 'blob:x');
    vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: create, revokeObjectURL: vi.fn() }));
    renderPage(<FinancialAnalyticsPage />, { path: '/admin/analytics/financial' });
    await screen.findByText('۱٬۵۹۰٬۰۰۰ تومان');
    await userEvent.selectOptions(screen.getByLabelText('وضعیت رزرو'), 'confirmed');
    await userEvent.click(screen.getByRole('button', { name: /خروجی Excel/ }));
    await waitFor(() => expect(create).toHaveBeenCalledTimes(1));
    await userEvent.click(screen.getByRole('button', { name: /خروجی PDF/ }));
    await waitFor(() => expect(create).toHaveBeenCalledTimes(2));
    const urls = fetch.mock.calls.map(([u]) => String(u));
    expect(urls.some((u) => u.includes('/financial/export.xlsx') && u.includes('status=confirmed'))).toBe(true);
    expect(urls.some((u) => u.includes('/financial/export.pdf') && u.includes('status=confirmed'))).toBe(true);
  });
});

describe('MarketingAnalyticsPage', () => {
  it('shows coupon performance, conversion and customer KPIs', async () => {
    mockFetch({ ...reference, 'GET /admin/analytics/marketing': () => marketing });
    renderPage(<MarketingAnalyticsPage />, { path: '/admin/analytics/marketing' });
    expect(await screen.findByText('SEKO10')).toBeInTheDocument();
    expect(screen.getByText('۸۳٫۳٪')).toBeInTheDocument();
    expect(screen.getByText('۱۰٪')).toBeInTheDocument();
    expect(screen.getByText('۱ از ۳')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /خروجی Excel/ })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /خروجی PDF/ })).toBeInTheDocument();
  });

  it('shows empty coupon state', async () => {
    mockFetch({ ...reference, 'GET /admin/analytics/marketing': () => ({ ...marketing, coupons: { ...marketing.coupons, redemptions: 0, items: [] } }) });
    renderPage(<MarketingAnalyticsPage />, { path: '/admin/analytics/marketing' });
    expect(await screen.findByText('در این بازه کوپنی استفاده نشده است.')).toBeInTheDocument();
  });
});
