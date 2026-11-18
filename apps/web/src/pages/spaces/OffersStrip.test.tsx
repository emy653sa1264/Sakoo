import { screen } from '@testing-library/react';
import { mockFetch, renderPage } from '@/test/render';
import SpaceDetailPage from './SpaceDetailPage';
import SpacesPage from './SpacesPage';

afterEach(() => vi.unstubAllGlobals());

const sports = [{ id: 'taekwondo', name: 'تکواندو' }];
const card = (over: object = {}) => ({
  id: 'o1', spaceId: 's1', spaceName: 'سالن تاتامی B', clubName: 'باشگاه آریا', sportId: 'taekwondo', cityId: 'fars-shiraz', date: '2030-01-05', start: '18:00', end: '19:00',
  originalPrice: 300000, discountPercent: 30, finalPrice: 210000, expiresAt: new Date(Date.now() + 2 * 3600_000 + 60_000).toISOString(), ...over,
});

describe('special offers strip', () => {
  it('renders cards with strikethrough price, percent badge and remaining time', async () => {
    mockFetch({
      'GET /reference/disciplines': () => sports,
      'GET /spaces': () => ({ items: [], total: 0, page: 1, pageSize: 12 }),
      'GET /offers': () => ({ items: [card()], total: 1, page: 1, pageSize: 4 }),
    });
    renderPage(<SpacesPage />, { path: '/spaces' });
    expect(await screen.findByRole('heading', { name: /پیشنهادهای ویژه/ })).toBeInTheDocument();
    expect(screen.getByText('۳۰٪ تخفیف')).toBeInTheDocument();
    expect(screen.getByText('۳۰۰٬۰۰۰').tagName).toBe('S');
    expect(screen.getByText('۲۱۰٬۰۰۰')).toBeInTheDocument();
    expect(screen.getByText(/⏱ ۲ ساعت/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /سالن تاتامی B/ })).toHaveAttribute('href', '/spaces/s1');
  });

  it('is hidden when there are no offers', async () => {
    mockFetch({
      'GET /reference/disciplines': () => sports,
      'GET /spaces': () => ({ items: [], total: 0, page: 1, pageSize: 12 }),
      'GET /offers': () => ({ items: [], total: 0, page: 1, pageSize: 4 }),
    });
    renderPage(<SpacesPage />, { path: '/spaces' });
    expect(await screen.findByText('فضایی پیدا نشد')).toBeInTheDocument();
    expect(screen.queryByText(/پیشنهادهای ویژه/)).toBeNull();
  });
});

describe('space detail offers', () => {
  it('marks discounted slots with the old price and percent badge', async () => {
    mockFetch({
      'GET /reference/disciplines': () => sports,
      'GET /spaces/s1': () => ({
        id: 's1', name: 'سالن تاتامی B', sportId: 'taekwondo', ownerKind: 'club', ownerName: 'رضا', status: 'published', address: 'شیراز', provinceId: 'fars', cityId: 'fars-shiraz',
        imageUrls: [], equipment: [], capacity: 10, pricingType: 'hourly', basePrice: 300000, schedule: [{ day: 0, start: '08:00', end: '12:00' }], createdAt: '2026-11-01T00:00:00.000Z', updatedAt: '2026-11-01T00:00:00.000Z',
      }),
      'GET /spaces/s1/offers': () => [card()],
    });
    renderPage(<SpaceDetailPage />, { path: '/spaces/s1', pattern: '/spaces/:id' });
    const section = await screen.findByRole('region', { name: 'پیشنهادهای ویژهٔ این فضا' });
    expect(section).toHaveTextContent('۳۰٪ تخفیف');
    expect(section).toHaveTextContent('۱۸:۰۰');
    expect(screen.getByText('۳۰۰٬۰۰۰').tagName).toBe('S');
    expect(screen.getByText('۲۱۰٬۰۰۰ تومان')).toBeInTheDocument();
  });
});
