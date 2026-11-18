import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { mockFetch, renderPage } from '@/test/render';
import SpaceDetailPage from './SpaceDetailPage';
import SpacesPage from './SpacesPage';

const sports = [{ id: 'taekwondo', name: 'تکواندو' }, { id: 'wushu', name: 'ووشو' }];
const card = { id: 's1', name: 'سالن تاتامی A', clubName: 'باشگاه آریا', sportId: 'taekwondo', cityId: 'fars-shiraz', pricingType: 'hourly', basePrice: 300000, capacity: 15 };
const detail = {
  ...card, ownerKind: 'club', ownerName: 'رضا آرین', status: 'published', description: 'سالن مجهز', address: 'شیراز، معالی‌آباد', provinceId: 'fars',
  imageUrls: ['/api/v1/public/files/f1', '/api/v1/public/files/f2'], equipment: ['رختکن', 'آینه'], schedule: [{ day: 0, start: '08:00', end: '12:00' }, { day: 2, start: '18:00', end: '20:00' }],
  createdAt: '2026-11-01T00:00:00.000Z', updatedAt: '2026-11-01T00:00:00.000Z',
};

afterEach(() => vi.unstubAllGlobals());

describe('SpacesPage', () => {
  it('lists cards and sends search and sport filters', async () => {
    const fetch = mockFetch({
      'GET /reference/disciplines': () => sports,
      'GET /spaces': (_b, u) => {
        const items = u.searchParams.get('sportId') === 'wushu' ? [] : [card];
        return { items, total: items.length, page: 1, pageSize: 12 };
      },
    });
    renderPage(<SpacesPage />, { path: '/spaces' });
    expect(await screen.findByText('سالن تاتامی A')).toBeInTheDocument();
    expect(screen.getByText(/باشگاه آریا/)).toBeInTheDocument();
    expect(screen.getByText('۳۰۰٬۰۰۰ تومان')).toBeInTheDocument();

    await userEvent.type(screen.getByLabelText('جستجوی فضا'), 'تاتامی');
    await waitFor(() => expect(fetch.mock.calls.some(([u]) => String(u).includes('q=%D8%AA%D8%A7%D8%AA%D8%A7%D9%85%DB%8C'))).toBe(true));

    await userEvent.click(await screen.findByRole('button', { name: 'ووشو' }));
    await waitFor(() => expect(fetch.mock.calls.some(([u]) => String(u).includes('sportId=wushu'))).toBe(true));
    expect(await screen.findByText('فضایی پیدا نشد')).toBeInTheDocument();
  });
});

describe('SpaceDetailPage', () => {
  it('shows images, equipment, weekly schedule and a disabled booking button', async () => {
    mockFetch({ 'GET /spaces/s1': () => detail, 'GET /reference/disciplines': () => sports });
    renderPage(<SpaceDetailPage />, { path: '/spaces/s1', pattern: '/spaces/:id' });
    expect(await screen.findByRole('heading', { name: 'سالن تاتامی A' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'تصویر ۲' })).toBeInTheDocument();
    expect(screen.getByText('رختکن')).toBeInTheDocument();
    expect(screen.getByText('آینه')).toBeInTheDocument();
    expect(screen.getByText('شنبه')).toBeInTheDocument();
    expect(screen.getByText('دوشنبه')).toBeInTheDocument();
    expect(screen.getByText(/۰۸:۰۰ – ۱۲:۰۰/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'رزرو' })).toBeDisabled();
    expect(screen.getByText('به‌زودی')).toBeInTheDocument();
  });
  it('shows a not-found state', async () => {
    mockFetch({ 'GET /reference/disciplines': () => sports });
    renderPage(<SpaceDetailPage />, { path: '/spaces/zzz', pattern: '/spaces/:id' });
    expect(await screen.findByText('فضا پیدا نشد')).toBeInTheDocument();
  });
});
