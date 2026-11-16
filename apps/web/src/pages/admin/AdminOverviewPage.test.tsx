import { screen, within } from '@testing-library/react';
import AdminOverviewPage from './AdminOverviewPage';
import { adminRoutes, mockApi, renderWithProviders } from './test-utils';

afterEach(() => vi.unstubAllGlobals());

describe('AdminOverviewPage', () => {
  it('summarises the review workload and links to the queue', async () => {
    mockApi(...adminRoutes());
    renderWithProviders(<AdminOverviewPage />, '/admin');
    expect(screen.getByRole('heading', { level: 1, name: 'نمای کلی' })).toBeInTheDocument();
    const kpis = screen.getByRole('region', { name: 'آمار بررسی' });
    expect(await within(kpis).findByText('۳۸')).toBeInTheDocument();
    expect(await screen.findByLabelText('هنرجو: ۱۸۴')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /رفتن به صف بررسی/ })).toHaveAttribute('href', '/admin/registrations');
  });
});
