import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { tehranToday } from '@/features/bookings/api';
import { BookingPanel } from '@/pages/spaces/BookingPanel';
import { mockFetch, renderPage } from '@/test/render';
import CheckoutPage from './CheckoutPage';

vi.mock('@/features/commerce/redirect', () => ({ goToGateway: vi.fn() }));
afterEach(() => vi.unstubAllGlobals());

const space = {
  id: 's1', name: 'سالن تاتامی A', clubName: 'باشگاه آریا', sportId: 'taekwondo', cityId: 'fars-shiraz', pricingType: 'hourly', basePrice: 300000, capacity: 15,
  ownerKind: 'club', ownerName: 'رضا آرین', status: 'published', address: 'شیراز', provinceId: 'fars', imageUrls: [], equipment: [], schedule: [],
  createdAt: '2026-11-01T00:00:00.000Z', updatedAt: '2026-11-01T00:00:00.000Z',
};

describe('BookingPanel with offers', () => {
  const day = () => [
    {
      date: tehranToday(),
      slots: [
        { start: '15:00', end: '16:00', price: 300000, state: 'free' },
        { start: '16:00', end: '17:00', price: 300000, state: 'free', offer: { percent: 30, finalPrice: 210000 } },
      ],
    },
  ];

  it('marks offer slots with the percent and old price, and totals the offer price', async () => {
    mockFetch({ 'GET /spaces/s1/availability': day });
    renderPage(<BookingPanel space={{ id: 's1', pricingType: 'hourly', basePrice: 300000 } as never} />, { path: '/spaces/s1', pattern: '/spaces/:id' });
    const offer = await screen.findByRole('button', { name: /ساعت ۱۶:۰۰.*تخفیف/ });
    expect(offer).toHaveTextContent('۳۰٪');
    expect(offer.querySelector('s')).toHaveTextContent('۳۰۰٬۰۰۰');
    await userEvent.click(offer);
    expect(screen.getByTestId('total')).toHaveTextContent('۲۱۰٬۰۰۰ تومان');
    await userEvent.click(screen.getByRole('button', { name: /ساعت ۱۵:۰۰/ }));
    expect(screen.getByTestId('total')).toHaveTextContent('۳۰۰٬۰۰۰ تومان');
  });
});

describe('CheckoutPage with the server quote', () => {
  const open = () => renderPage(<CheckoutPage />, { path: '/spaces/s1/book?date=2026-12-05&start=16:00&units=1', pattern: '/spaces/:id/book' });
  const routes = {
    'GET /spaces/s1': () => space,
    'GET /spaces/s1/availability': () => [{ date: '2026-12-05', slots: [{ start: '16:00', end: '17:00', price: 300000, state: 'free', offer: { percent: 30, finalPrice: 210000 } }] }],
    'GET /wallet': () => ({ balance: 800000, currency: 'IRT' }),
    'POST /bookings/quote': () => ({ breakdown: { originalPrice: 300000, clubDiscount: 90000, couponDiscount: 0, totalDiscount: 90000, finalPayable: 210000 }, offerId: 'o1' }),
  };

  it('shows the discount and charges the quoted amount', async () => {
    const fetch = mockFetch(routes);
    open();
    expect(await screen.findByRole('button', { name: /پرداخت ۲۱۰٬۰۰۰ تومان/ })).toBeEnabled();
    expect(screen.getByText('تخفیف ویژه')).toBeInTheDocument();
    expect(screen.getByText('−۹۰٬۰۰۰ تومان')).toBeInTheDocument();
    await waitFor(() => expect(fetch.mock.calls.some(([u, i]) => String(u).endsWith('/bookings/quote') && (i as RequestInit).method === 'POST')).toBe(true));
    const quote = fetch.mock.calls.find(([u]) => String(u).endsWith('/bookings/quote'))!;
    expect(JSON.parse((quote[1] as RequestInit).body as string)).toEqual({ spaceId: 's1', date: '2026-12-05', start: '16:00', units: 1 });
  });
});
