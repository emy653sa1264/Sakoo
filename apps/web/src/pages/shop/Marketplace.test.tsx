import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { cart } from '@/features/commerce/cart';
import { apiError, fakeAuth, me, mockFetch, renderPage } from '@/test/render';
import OrderPage from './OrderPage';
import ProductPage from './ProductPage';
import ShopPage from './ShopPage';
import StorePage from './StorePage';

vi.setConfig({ testTimeout: 30_000 });
beforeEach(() => cart.clear());
afterEach(() => vi.unstubAllGlobals());

const user = me({ firstName: 'سارا', lastName: 'محمدی', mobile: '09120000011', roles: [{ role: 'student', status: 'approved' }], activeRole: 'student' });
const pars = { name: 'ورزش‌سرای پارس', slug: 'pars-sport' };
const gloves = { id: 'p1', title: 'دستکش بوکس', slug: 'gloves', description: '', price: 1450000, category: 'تجهیزات', imageFileIds: [], inStock: true, seller: pars };
const belt = { id: 'p2', title: 'کمربند مشکی', slug: 'belt', description: '', price: 380000, category: 'لباس', imageFileIds: [], inStock: true, seller: null };

describe('marketplace — seller labels', () => {
  it('product cards show «فروشنده: <store>» linking to the store page, and SEKO’s own products «فروشگاه سِکو»', async () => {
    mockFetch({ 'GET /shop/products': () => ({ items: [gloves, belt], total: 2, page: 1, limit: 48, categories: [] }) });
    renderPage(<ShopPage />, { path: '/shop' });
    const link = await screen.findByRole('link', { name: 'فروشنده: ورزش‌سرای پارس' });
    expect(link).toHaveAttribute('href', '/shop/store/pars-sport');
    expect(within(screen.getByText('کمربند مشکی').closest('li')!).getByText('فروشگاه سِکو')).toBeInTheDocument();
  });

  it('the product page names the seller', async () => {
    mockFetch({ 'GET /shop/products/gloves': () => gloves });
    renderPage(<ProductPage />, { path: '/shop/gloves', pattern: '/shop/:slug' });
    expect(await screen.findByRole('link', { name: 'فروشنده: ورزش‌سرای پارس' })).toBeInTheDocument();
  });
});

describe('StorePage', () => {
  it('shows the store’s logo, name, city, description and its products', async () => {
    mockFetch({
      'GET /shop/stores/pars-sport': () => ({
        store: { id: 's1', name: pars.name, slug: pars.slug, description: 'لوازم ورزش‌های رزمی', logoFileId: 'f1', provinceId: 'fars', cityId: 'fars-shiraz', cityName: 'شیراز', active: true, createdAt: '2026-11-01T00:00:00Z' },
        items: [gloves],
        total: 1,
        page: 1,
        limit: 48,
      }),
    });
    renderPage(<StorePage />, { path: '/shop/store/pars-sport', pattern: '/shop/store/:slug' });
    expect(await screen.findByRole('heading', { level: 1, name: pars.name })).toBeInTheDocument();
    expect(screen.getByText('شیراز')).toBeInTheDocument();
    expect(screen.getByText('لوازم ورزش‌های رزمی')).toBeInTheDocument();
    expect(screen.getByText('دستکش بوکس')).toBeInTheDocument();
    expect(screen.getByRole('img', { name: `لوگوی ${pars.name}` })).toBeInTheDocument();
  });

  it('a missing or deactivated store shows a not-found state', async () => {
    mockFetch({ 'GET /shop/stores/x': () => apiError(404, 'STORE_NOT_FOUND', 'فروشگاه یافت نشد.') });
    renderPage(<StorePage />, { path: '/shop/store/x', pattern: '/shop/store/:slug' });
    expect(await screen.findByText('این فروشگاه پیدا نشد')).toBeInTheDocument();
  });
});

describe('OrderPage — parts', () => {
  const order = (partStatus: string) => ({
    id: 'o1',
    number: 100001,
    items: [
      { productId: 'p2', title: 'کمربند مشکی', price: 380000, qty: 1, lineTotal: 380000 },
      { productId: 'p1', title: 'دستکش بوکس', price: 1450000, qty: 1, lineTotal: 1450000, sellerId: 'u9' },
    ],
    parts: [
      { key: 'seko', sellerId: null, store: null, subtotal: 380000, status: 'paid' },
      { key: 'u9', sellerId: 'u9', store: pars, subtotal: 1450000, status: partStatus, trackingCode: partStatus === 'shipped' ? '1234567890' : undefined },
    ],
    total: 1830000,
    status: 'processing',
    payWith: 'wallet',
    shipping: { fullName: 'سارا محمدی', mobile: '09120000011', provinceId: 'fars', cityId: 'shiraz', address: 'شیراز، خیابان زند', postalCode: '7134567890' },
    history: [{ status: 'pending_payment', at: '2026-11-15T08:00:00.000Z' }, { status: 'paid', at: '2026-11-15T08:01:00.000Z' }],
    createdAt: '2026-11-15T08:00:00.000Z',
  });

  it('groups items by seller with each part’s status and tracking code; «دریافت کردم» confirms a shipped part', async () => {
    let current = order('shipped');
    const fetch = mockFetch({
      'GET /shop/orders/o1': () => current,
      'POST /shop/orders/o1/parts/u9/confirm': () => (current = order('delivered')),
    });
    renderPage(<OrderPage />, { path: '/shop/orders/o1', pattern: '/shop/orders/:id', auth: fakeAuth({ user }) });
    const part = await screen.findByRole('region', { name: 'مرسولهٔ ورزش‌سرای پارس' });
    expect(within(part).getByText('دستکش بوکس')).toBeInTheDocument();
    expect(within(part).getByText('۱۲۳۴۵۶۷۸۹۰')).toBeInTheDocument();
    const seko = screen.getByRole('region', { name: 'مرسولهٔ فروشگاه سِکو' });
    expect(within(seko).getByText('کمربند مشکی')).toBeInTheDocument();
    expect(within(seko).queryByRole('button', { name: 'دریافت کردم' })).not.toBeInTheDocument();
    await userEvent.click(within(part).getByRole('button', { name: 'دریافت کردم' }));
    await waitFor(() => expect(fetch.mock.calls.some(([u, i]) => String(u).includes('/parts/u9/confirm') && i?.method === 'POST')).toBe(true));
    expect(await within(part).findByText('تحویل شد')).toBeInTheDocument();
  });

  it('«گزارش مشکل» sends the reason and shows that payout is on hold', async () => {
    let current: ReturnType<typeof order> & { parts: Record<string, unknown>[] } = order('shipped');
    const fetch = mockFetch({
      'GET /shop/orders/o1': () => current,
      'POST /shop/orders/o1/parts/u9/dispute': () => {
        current = order('shipped');
        current.parts[1] = { ...current.parts[1], disputed: true, disputeReason: 'بسته هنوز نرسیده است' };
        return current;
      },
    });
    renderPage(<OrderPage />, { path: '/shop/orders/o1', pattern: '/shop/orders/:id', auth: fakeAuth({ user }) });
    const part = await screen.findByRole('region', { name: 'مرسولهٔ ورزش‌سرای پارس' });
    await userEvent.click(within(part).getByRole('button', { name: 'گزارش مشکل' }));
    await userEvent.type(within(part).getByLabelText('مشکل چیست؟'), 'بسته هنوز نرسیده است');
    await userEvent.click(within(part).getByRole('button', { name: 'ثبت گزارش' }));
    await waitFor(() => {
      const call = fetch.mock.calls.find(([u, i]) => String(u).includes('/parts/u9/dispute') && i?.method === 'POST');
      expect(JSON.parse(String(call![1]!.body))).toEqual({ reason: 'بسته هنوز نرسیده است' });
    });
    expect(await within(part).findByText(/مشکل این مرسوله گزارش شد/)).toBeInTheDocument();
    expect(within(part).queryByRole('button', { name: 'گزارش مشکل' })).not.toBeInTheDocument();
  });
});
