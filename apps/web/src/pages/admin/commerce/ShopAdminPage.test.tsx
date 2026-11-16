import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { fakeAuth, mockFetch, renderPage } from '@/test/render';
import { admin } from '../test-utils';
import ShopAdminPage from './ShopAdminPage';

const upload = vi.fn();
vi.mock('@/lib/api', async (orig) => ({ ...(await orig<typeof import('@/lib/api')>()), uploadFile: (...a: unknown[]) => upload(...a) }));

vi.setConfig({ testTimeout: 30_000 });
beforeAll(() => {
  URL.createObjectURL ??= () => 'blob:x';
  URL.revokeObjectURL ??= () => {};
});
afterEach(() => {
  vi.unstubAllGlobals();
  upload.mockReset();
});

const product = (over: object = {}) => ({
  id: 'p1',
  title: 'کمربند مشکی تکواندو',
  slug: 'black-belt',
  description: '',
  price: 380000,
  category: 'کمربند',
  imageFileIds: [],
  inStock: true,
  stock: 12,
  active: true,
  createdAt: '2026-11-10T08:00:00.000Z',
  updatedAt: '2026-11-10T08:00:00.000Z',
  ...over,
});
const order = (over: object = {}) => ({
  id: 'o1',
  number: 100001,
  items: [{ productId: 'p1', title: 'کمربند مشکی تکواندو', price: 380000, qty: 1, lineTotal: 380000 }],
  total: 380000,
  status: 'paid',
  payWith: 'wallet',
  shipping: { fullName: 'سارا محمدی', mobile: '09120000011', provinceId: 'fars', cityId: 'shiraz', address: 'شیراز، خیابان زند', postalCode: '7134567890' },
  history: [{ status: 'pending_payment', at: '2026-11-15T08:00:00.000Z' }, { status: 'paid', at: '2026-11-15T08:01:00.000Z' }],
  createdAt: '2026-11-15T08:00:00.000Z',
  user: { id: 'u1', mobile: '09120000011', name: 'سارا محمدی' },
  ...over,
});
const page = <T,>(items: T[]) => ({ items, total: items.length, page: 1, limit: 100 });
const auth = () => fakeAuth({ user: admin });
const bodyOf = (fetch: ReturnType<typeof mockFetch>, method: string) => {
  const c = fetch.mock.calls.find(([, i]) => i?.method === method);
  return c ? { path: new URL(String(c[0]), 'http://x').pathname, body: c[1]?.body ? JSON.parse(String(c[1].body)) : undefined } : undefined;
};

describe('ShopAdminPage — products', () => {
  it('creates a product from Persian-digit price and stock with an uploaded image', async () => {
    upload.mockResolvedValue({ id: 'f1', mime: 'image/png', size: 100, originalName: 'belt.png' });
    const fetch = mockFetch({
      'GET /admin/shop/products': () => page([product()]),
      'POST /admin/shop/products': (b) => product({ id: 'p2', ...(b as object) }),
      'GET /files/f1': () => new Response('x', { headers: { 'Content-Type': 'image/png' } }),
    });
    renderPage(<ShopAdminPage />, { path: '/admin/shop', auth: auth() });
    expect(await screen.findByText('کمربند مشکی تکواندو')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'محصول جدید' }));
    const dialog = await screen.findByRole('dialog');
    await userEvent.type(within(dialog).getByLabelText('عنوان'), 'دوبوک تمرینی');
    await userEvent.type(within(dialog).getByLabelText('نامک (آدرس)'), 'dobok-150');
    await userEvent.type(within(dialog).getByLabelText('دسته'), 'لباس');
    await userEvent.type(within(dialog).getByLabelText('قیمت'), '۱٬۲۵۰٬۰۰۰');
    await userEvent.type(within(dialog).getByLabelText('موجودی انبار'), '۲۰');
    await userEvent.upload(within(dialog).getByLabelText('افزودن تصویر'), new File(['x'], 'dobok.png', { type: 'image/png' }));
    await waitFor(() => expect(upload).toHaveBeenCalledWith('photo', expect.any(File), expect.any(Function)));
    await userEvent.click(within(dialog).getByRole('button', { name: 'ذخیرهٔ محصول' }));
    await waitFor(() => expect(bodyOf(fetch, 'POST')).toBeDefined());
    expect(bodyOf(fetch, 'POST')!.body).toEqual({
      title: 'دوبوک تمرینی',
      slug: 'dobok-150',
      description: '',
      price: 1250000,
      category: 'لباس',
      imageFileIds: ['f1'],
      stock: 20,
      active: true,
    });
  });

  it('validates required fields before saving', async () => {
    const fetch = mockFetch({ 'GET /admin/shop/products': () => page([]) });
    renderPage(<ShopAdminPage />, { path: '/admin/shop', auth: auth() });
    await userEvent.click(await screen.findByRole('button', { name: 'محصول جدید' }));
    const dialog = await screen.findByRole('dialog');
    await userEvent.click(within(dialog).getByRole('button', { name: 'ذخیرهٔ محصول' }));
    expect(within(dialog).getByText('قیمت را وارد کنید.')).toBeInTheDocument();
    expect(within(dialog).getByText('نامک فقط شامل حروف، اعداد و خط تیره است.')).toBeInTheDocument();
    expect(fetch.mock.calls.some(([, i]) => i?.method === 'POST')).toBe(false);
  });

  it('edits only changed fields and toggles active', async () => {
    const fetch = mockFetch({
      'GET /admin/shop/products': () => page([product()]),
      'PATCH /admin/shop/products/p1': (b) => product(b as object),
    });
    renderPage(<ShopAdminPage />, { path: '/admin/shop', auth: auth() });
    const row = await screen.findByRole('row', { name: /کمربند مشکی تکواندو/ });
    await userEvent.click(within(row).getByRole('switch', { name: 'نمایش در فروشگاه' }));
    await waitFor(() => expect(bodyOf(fetch, 'PATCH')).toEqual({ path: '/api/v1/admin/shop/products/p1', body: { active: false } }));
  });

  it('deletes a product after confirmation', async () => {
    const fetch = mockFetch({ 'GET /admin/shop/products': () => page([product()]), 'DELETE /admin/shop/products/p1': () => undefined });
    renderPage(<ShopAdminPage />, { path: '/admin/shop', auth: auth() });
    const row = await screen.findByRole('row', { name: /کمربند مشکی تکواندو/ });
    await userEvent.click(within(row).getByRole('button', { name: 'حذف کمربند مشکی تکواندو' }));
    await userEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'حذف محصول' }));
    await waitFor(() => expect(bodyOf(fetch, 'DELETE')?.path).toBe('/api/v1/admin/shop/products/p1'));
  });
});

describe('ShopAdminPage — marketplace', () => {
  it('shows the seller column and filters products by seller', async () => {
    const fetch = mockFetch({
      'GET /admin/shop/products': () =>
        page([product(), product({ id: 'p2', title: 'دستکش بوکس', seller: { name: 'ورزش‌سرای پارس', slug: 'pars-sport' }, sellerId: 'u9' })]),
      'GET /admin/shop/stores': () => page([{ id: 's1', name: 'ورزش‌سرای پارس', slug: 'pars-sport', ownerId: 'u9', active: true, productCount: 1, description: '', provinceId: 'fars', cityId: 'fars-shiraz', createdAt: '2026-11-01T00:00:00Z' }]),
    });
    renderPage(<ShopAdminPage />, { path: '/admin/shop', auth: auth() });
    expect(await screen.findByRole('columnheader', { name: 'فروشنده' })).toBeInTheDocument();
    expect(within(await screen.findByRole('row', { name: /دستکش بوکس/ })).getByText('ورزش‌سرای پارس')).toBeInTheDocument();
    expect(within(screen.getByRole('row', { name: /کمربند مشکی تکواندو/ })).getByText('فروشگاه سِکو')).toBeInTheDocument();
    await userEvent.selectOptions(await screen.findByLabelText('فروشنده'), 'u9');
    await waitFor(() =>
      expect(fetch.mock.calls.some(([u]) => new URL(String(u), 'http://x').searchParams.get('seller') === 'u9')).toBe(true),
    );
  });

  it('lists stores and deactivates one', async () => {
    const store = { id: 's1', name: 'ورزش‌سرای پارس', slug: 'pars-sport', ownerId: 'u9', owner: { id: 'u9', mobile: '09120000028', name: 'حسین پارسا' }, active: true, productCount: 3, description: '', provinceId: 'fars', cityId: 'fars-shiraz', cityName: 'شیراز', createdAt: '2026-11-01T00:00:00Z' };
    const fetch = mockFetch({
      'GET /admin/shop/stores': () => page([store]),
      'PATCH /admin/shop/stores/s1': (b) => ({ ...store, ...(b as object) }),
    });
    renderPage(<ShopAdminPage />, { path: '/admin/shop?tab=stores', auth: auth() });
    const row = await screen.findByRole('row', { name: /ورزش‌سرای پارس/ });
    expect(within(row).getByText('حسین پارسا')).toBeInTheDocument();
    await userEvent.click(within(row).getByRole('switch', { name: 'فعال بودن ورزش‌سرای پارس' }));
    await waitFor(() => expect(bodyOf(fetch, 'PATCH')).toEqual({ path: '/api/v1/admin/shop/stores/s1', body: { active: false } }));
  });

  it('shows an order’s parts and moves a seller’s part', async () => {
    const fetch = mockFetch({
      'GET /admin/shop/orders': () =>
        page([
          order({
            parts: [
              { key: 'seko', sellerId: null, store: null, subtotal: 380000, status: 'paid' },
              { key: 'u9', sellerId: 'u9', store: { name: 'ورزش‌سرای پارس', slug: 'pars-sport' }, subtotal: 1450000, status: 'shipped', trackingCode: '777' },
            ],
          }),
        ]),
      'PATCH /admin/shop/orders/o1/status': () => order(),
      'GET /reference/provinces': () => [{ id: 'fars', name: 'فارس' }],
      'GET /reference/provinces/fars/cities': () => [{ id: 'shiraz', name: 'شیراز' }],
    });
    renderPage(<ShopAdminPage />, { path: '/admin/shop?tab=orders', auth: auth() });
    await userEvent.click(await screen.findByRole('button', { name: /سفارش ۱۰۰۰۰۱/ }));
    const part = await screen.findByRole('group', { name: 'بخش ورزش‌سرای پارس' });
    expect(within(part).getByText('۷۷۷')).toBeInTheDocument();
    await userEvent.click(within(part).getByRole('button', { name: 'تحویل شد' }));
    await waitFor(() => expect(bodyOf(fetch, 'PATCH')).toEqual({ path: '/api/v1/admin/shop/orders/o1/status', body: { status: 'delivered', sellerId: 'u9' } }));
  });
});

describe('ShopAdminPage — orders', () => {
  it('moves an order to its next status', async () => {
    const fetch = mockFetch({
      'GET /admin/shop/orders': () => page([order()]),
      'PATCH /admin/shop/orders/o1/status': (b) => order(b as object),
      'GET /reference/provinces': () => [{ id: 'fars', name: 'فارس' }],
      'GET /reference/provinces/fars/cities': () => [{ id: 'shiraz', name: 'شیراز' }],
    });
    renderPage(<ShopAdminPage />, { path: '/admin/shop?tab=orders', auth: auth() });
    await userEvent.click(await screen.findByRole('button', { name: /سفارش ۱۰۰۰۰۱/ }));
    expect(await screen.findByText(/فارس، شیراز/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'ارسال شد' })).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'در حال آماده‌سازی' }));
    await waitFor(() => expect(bodyOf(fetch, 'PATCH')).toEqual({ path: '/api/v1/admin/shop/orders/o1/status', body: { status: 'processing' } }));
  });
});
