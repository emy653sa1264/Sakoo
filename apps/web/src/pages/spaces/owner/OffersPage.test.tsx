import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { apiError, mockFetch, renderPage } from '@/test/render';
import OffersPage from './OffersPage';

vi.setConfig({ testTimeout: 30_000 });
afterEach(() => vi.unstubAllGlobals());

const everyDay = [0, 1, 2, 3, 4, 5, 6].map((day) => ({ day, start: '08:00', end: '12:00' }));
const space = { id: 's1', name: 'سالن تاتامی B', status: 'published', sportId: 'taekwondo', pricingType: 'hourly', basePrice: 300000, schedule: everyDay, imageUrls: [], equipment: [], capacity: 10 };
const offer = (over: object = {}) => ({
  id: 'o1', spaceId: 's1', spaceName: 'سالن تاتامی B', date: '2030-01-05', start: '08:00', end: '09:00', units: 1, originalPrice: 300000, discountPercent: 30,
  discountAmount: 90000, finalPrice: 210000, expiresAt: '2030-01-04T08:00:00.000Z', status: 'active', createdAt: '2029-12-01T00:00:00.000Z', ...over,
});

describe('OffersPage', () => {
  it('shows a live preview as the percent changes', async () => {
    mockFetch({ 'GET /spaces/mine': () => [space], 'GET /offers/mine': () => [] });
    renderPage(<OffersPage />, { path: '/club/offers' });
    const percent = await screen.findByLabelText(/درصد تخفیف/);
    await userEvent.clear(percent);
    await userEvent.type(percent, '30');
    expect(await screen.findByText('۳۰۰٬۰۰۰ ← ۲۱۰٬۰۰۰ (تخفیف ۹۰٬۰۰۰)')).toBeInTheDocument();
    await userEvent.clear(percent);
    await userEvent.type(percent, '50');
    expect(await screen.findByText('۳۰۰٬۰۰۰ ← ۱۵۰٬۰۰۰ (تخفیف ۱۵۰٬۰۰۰)')).toBeInTheDocument();
  });

  it('submits and shows the server error in Persian', async () => {
    const fetch = mockFetch({
      'GET /spaces/mine': () => [space],
      'GET /offers/mine': () => [],
      'POST /offers/mine': () => apiError(409, 'OFFER_EXISTS', 'برای این بازهٔ زمانی پیشنهاد دیگری ثبت شده است.'),
    });
    renderPage(<OffersPage />, { path: '/club/offers' });
    const percent = await screen.findByLabelText(/درصد تخفیف/);
    await userEvent.type(percent, '30');
    await userEvent.click(screen.getByRole('button', { name: 'انتشار پیشنهاد' }));
    expect(await screen.findByText('برای این بازهٔ زمانی پیشنهاد دیگری ثبت شده است.')).toBeInTheDocument();
    const post = fetch.mock.calls.find(([, i]) => (i as RequestInit | undefined)?.method === 'POST');
    const sent = JSON.parse(String((post![1] as RequestInit).body));
    expect(sent).toMatchObject({ spaceId: 's1', start: '08:00', units: 1, discountPercent: 30 });
    expect(sent.originalPrice).toBeUndefined();
  });

  it('rejects a percent above 90 before calling the server', async () => {
    const fetch = mockFetch({ 'GET /spaces/mine': () => [space], 'GET /offers/mine': () => [] });
    renderPage(<OffersPage />, { path: '/club/offers' });
    await userEvent.type(await screen.findByLabelText(/درصد تخفیف/), '95');
    await userEvent.click(screen.getByRole('button', { name: 'انتشار پیشنهاد' }));
    expect(await screen.findByText('درصد تخفیف حداکثر ۹۰٪ است.')).toBeInTheDocument();
    expect(fetch.mock.calls.some(([, i]) => (i as RequestInit | undefined)?.method === 'POST')).toBe(false);
  });

  it('lists offers with pause and activate actions', async () => {
    const fetch = mockFetch({
      'GET /spaces/mine': () => [space],
      'GET /offers/mine': () => [offer(), offer({ id: 'o2', status: 'paused', start: '10:00' }), offer({ id: 'o3', status: 'booked', start: '11:00' })],
      'POST /offers/mine/o1/pause': () => offer({ status: 'paused' }),
      'POST /offers/mine/o2/activate': () => offer({ id: 'o2' }),
    });
    renderPage(<OffersPage />, { path: '/club/offers' });
    const rows = await screen.findAllByRole('row');
    expect(rows).toHaveLength(4);
    expect(within(rows[1]).getByText('فعال')).toBeInTheDocument();
    expect(within(rows[3]).getByText('رزرو شد')).toBeInTheDocument();
    expect(within(rows[3]).queryByRole('button')).toBeNull();
    await userEvent.click(within(rows[1]).getByRole('button', { name: 'مکث' }));
    await waitFor(() => expect(fetch.mock.calls.some(([u]) => String(u).endsWith('/offers/mine/o1/pause'))).toBe(true));
    await userEvent.click(within(rows[2]).getByRole('button', { name: 'فعال‌سازی' }));
    await waitFor(() => expect(fetch.mock.calls.some(([u]) => String(u).endsWith('/offers/mine/o2/activate'))).toBe(true));
  });
});
