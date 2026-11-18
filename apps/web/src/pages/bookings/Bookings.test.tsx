import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { apiError, mockFetch, renderPage } from '@/test/render';
import CheckoutPage from './CheckoutPage';
import MyBookingsPage from './MyBookingsPage';
import OwnerBookingsPage from './owner/OwnerBookingsPage';

const goToGateway = vi.fn();
vi.mock('@/features/commerce/redirect', () => ({ goToGateway: (u: string) => goToGateway(u) }));

const space = {
  id: 's1', name: 'سالن تاتامی A', clubName: 'باشگاه آریا', sportId: 'taekwondo', cityId: 'fars-shiraz', pricingType: 'hourly', basePrice: 300000, capacity: 15,
  ownerKind: 'club', ownerName: 'رضا آرین', status: 'published', address: 'شیراز', provinceId: 'fars', imageUrls: [], equipment: [], schedule: [],
  createdAt: '2026-11-01T00:00:00.000Z', updatedAt: '2026-11-01T00:00:00.000Z',
};
const slot = (start: string, end: string, state = 'free') => ({ start, end, price: 300000, state });
const availability = [{ date: '2026-12-05', slots: [slot('18:00', '19:00'), slot('19:00', '20:00')] }];
const price = (n: number) => ({ originalPrice: n, clubDiscount: 0, couponDiscount: 0, totalDiscount: 0, finalPayable: n });
const booking = (over: Record<string, unknown> = {}) => ({
  id: 'b1', spaceId: 's1', spaceName: 'سالن تاتامی A', clubName: 'باشگاه آریا', customerId: 'u1', customerName: 'سارا محمدی', date: '2026-12-05', start: '18:00', end: '19:00',
  durationMinutes: 60, price: price(300000), status: 'confirmed', paymentStatus: 'paid', createdAt: '2026-11-20T10:00:00.000Z', ...over,
});

afterEach(() => {
  vi.unstubAllGlobals();
  goToGateway.mockReset();
});

describe('CheckoutPage', () => {
  const routes = (extra: Parameters<typeof mockFetch>[0] = {}) => ({
    'GET /spaces/s1': () => space,
    'GET /spaces/s1/availability': () => availability,
    'GET /wallet': () => ({ balance: 800000, currency: 'IRT' }),
    ...extra,
  });
  const open = () => renderPage(<CheckoutPage />, { path: '/spaces/s1/book?date=2026-12-05&start=18:00&units=2', pattern: '/spaces/:id/book' });

  it('shows the server price breakdown and the wallet balance', async () => {
    mockFetch(routes());
    open();
    expect(await screen.findByText('سالن تاتامی A')).toBeInTheDocument();
    expect(await screen.findByText('قیمت اصلی')).toBeInTheDocument();
    expect(screen.getAllByText('۶۰۰٬۰۰۰ تومان').length).toBeGreaterThan(0);
    expect(screen.getByText(/۸۰۰٬۰۰۰ تومان/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /پرداخت ۶۰۰٬۰۰۰ تومان/ })).toBeEnabled();
  });

  it('pays by wallet and goes to my bookings', async () => {
    const fetch = mockFetch(routes({ 'POST /bookings': () => booking({ id: 'b9' }), 'GET /bookings/mine': () => ({ items: [], total: 0, page: 1, pageSize: 50 }) }));
    open();
    await userEvent.click(await screen.findByRole('button', { name: /پرداخت ۶۰۰٬۰۰۰ تومان/ }));
    await waitFor(() => expect(screen.getByTestId('where')).toHaveTextContent('/bookings'));
    const post = fetch.mock.calls.find(([u, i]) => String(u).endsWith('/bookings') && (i as RequestInit | undefined)?.method === 'POST')!;
    expect(JSON.parse((post[1] as RequestInit).body as string)).toEqual({ spaceId: 's1', date: '2026-12-05', start: '18:00', units: 2, payWith: 'wallet' });
  });

  it('pays through the gateway by redirecting', async () => {
    mockFetch(routes({ 'POST /bookings': () => ({ booking: booking({ status: 'pending', paymentStatus: 'unpaid' }), redirectUrl: 'https://gw.example/pay/1' }) }));
    open();
    await userEvent.click(await screen.findByRole('radio', { name: /درگاه بانکی/ }));
    await userEvent.click(screen.getByRole('button', { name: /پرداخت ۶۰۰٬۰۰۰ تومان/ }));
    await waitFor(() => expect(goToGateway).toHaveBeenCalledWith('https://gw.example/pay/1'));
  });

  it('a taken slot shows the Persian message and refreshes the slots', async () => {
    let calls = 0;
    mockFetch(
      routes({
        'GET /spaces/s1/availability': () => { calls++; return availability; },
        'POST /bookings': () => apiError(409, 'SLOT_TAKEN', 'این ساعت قبلاً رزرو شده است.'),
      }),
    );
    open();
    await userEvent.click(await screen.findByRole('button', { name: /پرداخت ۶۰۰٬۰۰۰ تومان/ }));
    expect(await screen.findByText('این ساعت قبلاً رزرو شده است.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'انتخاب ساعت دیگر' })).toBeInTheDocument();
    await waitFor(() => expect(calls).toBeGreaterThan(1));
  });

  it('disables paying with the wallet when the balance is short', async () => {
    mockFetch(routes({ 'GET /wallet': () => ({ balance: 1000, currency: 'IRT' }) }));
    open();
    expect(await screen.findByText(/موجودی کافی نیست/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /پرداخت ۶۰۰٬۰۰۰ تومان/ })).toBeDisabled();
  });
});

describe('MyBookingsPage', () => {
  it('has the three tabs, status pills, and a cancel flow that states the refund rule', async () => {
    const upcoming = [booking(), booking({ id: 'b2', start: '20:00', end: '21:00', status: 'pending', paymentStatus: 'paid' }), booking({ id: 'b3', status: 'pending', paymentStatus: 'unpaid', holdExpiresAt: '2030-01-01T00:00:00.000Z' })];
    const fetch = mockFetch({
      'GET /bookings/mine': (_b, u) => {
        const tab = u.searchParams.get('tab');
        const items = tab === 'upcoming' ? upcoming : tab === 'cancelled' ? [booking({ id: 'b4', status: 'cancelled', paymentStatus: 'refunded', refundAmount: 300000 })] : [];
        return { items, total: items.length, page: 1, pageSize: 50 };
      },
      'POST /bookings/b1/cancel': () => booking({ status: 'cancelled', paymentStatus: 'refunded', refundAmount: 300000 }),
    });
    renderPage(<MyBookingsPage />, { path: '/bookings' });
    expect(await screen.findByText('تأییدشده')).toBeInTheDocument();
    expect(screen.getByText('در انتظار تأیید مالک')).toBeInTheDocument();
    expect(screen.getByText('در انتظار پرداخت')).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'پیش‌رو' })).toHaveAttribute('aria-selected', 'true');

    const card = screen.getAllByRole('article')[0]!;
    await userEvent.click(within(card).getByRole('button', { name: 'لغو رزرو' }));
    expect(within(card).getByText(/لغو رایگان/)).toBeInTheDocument();
    await userEvent.click(within(card).getByRole('button', { name: 'تأیید لغو' }));
    await waitFor(() => expect(fetch.mock.calls.some(([u, i]) => String(u).endsWith('/bookings/b1/cancel') && (i as RequestInit).method === 'POST')).toBe(true));

    await userEvent.click(screen.getByRole('tab', { name: 'لغوشده' }));
    expect(await screen.findByText(/۳۰۰٬۰۰۰ تومان به کیف پول برگشت/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('tab', { name: 'گذشته' }));
    expect(await screen.findByText('رزروی در این بخش نیست')).toBeInTheDocument();
  });
});

describe('OwnerBookingsPage', () => {
  it('confirms a pending booking and rejects with a reason', async () => {
    const items = [booking({ id: 'p1', status: 'pending', paymentStatus: 'paid' }), booking({ id: 'c1', start: '20:00', end: '21:00' })];
    const fetch = mockFetch({
      'GET /bookings/owner': () => ({ items, total: 2, page: 1, pageSize: 50 }),
      'POST /bookings/owner/p1/confirm': () => booking({ id: 'p1' }),
      'POST /bookings/owner/c1/reject': () => booking({ id: 'c1', status: 'rejected' }),
    });
    renderPage(<OwnerBookingsPage />, { path: '/club/bookings' });
    expect((await screen.findAllByText('سارا محمدی')).length).toBe(2);
    await userEvent.click(screen.getByRole('button', { name: 'تأیید رزرو' }));
    await waitFor(() => expect(fetch.mock.calls.some(([u]) => String(u).endsWith('/bookings/owner/p1/confirm'))).toBe(true));

    const rejectBtns = screen.getAllByRole('button', { name: 'رد رزرو' });
    await userEvent.click(rejectBtns[rejectBtns.length - 1]!);
    const send = screen.getByRole('button', { name: 'ثبت رد' });
    expect(send).toBeDisabled();
    await userEvent.type(screen.getByLabelText('دلیل رد'), 'سالن در دسترس نیست');
    await userEvent.click(send);
    await waitFor(() => {
      const call = fetch.mock.calls.find(([u]) => String(u).endsWith('/bookings/owner/c1/reject'))!;
      expect(JSON.parse((call[1] as RequestInit).body as string)).toEqual({ reason: 'سالن در دسترس نیست' });
    });
  });
});
