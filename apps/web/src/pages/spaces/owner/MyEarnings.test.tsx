import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { mockFetch, renderPage } from '@/test/render';
import MyEarningsPage from './MyEarningsPage';

const row = (over = {}) => ({
  id: 'e1', bookingId: 'b1', spaceId: 's1', spaceName: 'سالن تاتامی A', date: '2026-12-05', start: '18:00', gross: 300000,
  commissionPercent: 10, commissionAmount: 30000, ownerAmount: 270000, status: 'pending', paidAt: '2026-11-20T10:00:00.000Z', ...over,
});

afterEach(() => vi.unstubAllGlobals());

describe('MyEarningsPage', () => {
  it('shows the summary and per-booking rows', async () => {
    mockFetch({
      'GET /earnings/mine': () => ({
        summary: { gross: 600000, commissionPaid: 60000, pending: 270000, settled: 270000, bookings: 2 },
        items: [row(), row({ id: 'e2', status: 'settled' })], total: 2, page: 1, pageSize: 10,
      }),
    });
    renderPage(<MyEarningsPage />, { path: '/club/earnings' });
    expect(await screen.findByRole('heading', { name: 'درآمد من' })).toBeInTheDocument();
    expect(await screen.findAllByText('سالن تاتامی A')).toHaveLength(2);
    expect(screen.getByText('در انتظار پایان جلسه')).toBeInTheDocument();
    expect(screen.getByText('واریز شد')).toBeInTheDocument();
    expect(screen.getByText('کارمزد سکو')).toBeInTheDocument();
  });

  it('sends the date filter and shows an empty state', async () => {
    const fetch = mockFetch({
      'GET /earnings/mine': () => ({ summary: { gross: 0, commissionPaid: 0, pending: 0, settled: 0, bookings: 0 }, items: [], total: 0, page: 1, pageSize: 10 }),
    });
    renderPage(<MyEarningsPage />, { path: '/club/earnings' });
    expect(await screen.findByText('هنوز درآمدی ثبت نشده')).toBeInTheDocument();
    await userEvent.type(screen.getByLabelText('از تاریخ'), '2026-11-01');
    await waitFor(() => expect(fetch.mock.calls.some(([u]) => String(u).includes('from=2026-11-01'))).toBe(true));
  });
});
