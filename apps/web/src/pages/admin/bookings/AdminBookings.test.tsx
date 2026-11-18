import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { mockFetch, renderPage } from '@/test/render';
import AdminBookingsPage from './AdminBookingsPage';

const b = {
  id: 'b1', spaceId: 's1', spaceName: 'سالن تاتامی A', clubName: 'باشگاه آریا', customerId: 'u1', customerName: 'سارا محمدی', date: '2026-12-05', start: '18:00', end: '19:00',
  durationMinutes: 60, price: { originalPrice: 300000, clubDiscount: 0, couponDiscount: 0, totalDiscount: 0, finalPayable: 300000 }, status: 'confirmed', paymentStatus: 'paid', createdAt: '2026-11-20T10:00:00.000Z',
};

afterEach(() => vi.unstubAllGlobals());

describe('AdminBookingsPage', () => {
  it('lists bookings, searches, and cancels with a reason', async () => {
    const fetch = mockFetch({
      'GET /admin/bookings': () => ({ items: [b], total: 1, page: 1, pageSize: 50 }),
      'POST /admin/bookings/b1/cancel': () => ({ ...b, status: 'cancelled' }),
    });
    renderPage(<AdminBookingsPage />, { path: '/admin/bookings' });
    expect(await screen.findByText('سالن تاتامی A')).toBeInTheDocument();
    expect(screen.getByText('سارا محمدی')).toBeInTheDocument();
    await userEvent.type(screen.getByLabelText('جستجوی رزرو'), 'سارا');
    await waitFor(() => expect(fetch.mock.calls.some(([u]) => String(u).includes('q='))).toBe(true));
    await userEvent.click(screen.getByRole('button', { name: 'لغو رزرو' }));
    await userEvent.type(screen.getByLabelText('دلیل لغو'), 'شکایت');
    await userEvent.click(screen.getByRole('button', { name: 'تأیید لغو' }));
    await waitFor(() => {
      const call = fetch.mock.calls.find(([u]) => String(u).endsWith('/admin/bookings/b1/cancel'))!;
      expect(JSON.parse((call[1] as RequestInit).body as string)).toEqual({ reason: 'شکایت' });
    });
  });
});
