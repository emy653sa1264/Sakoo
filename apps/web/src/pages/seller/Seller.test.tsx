import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { fakeAuth, me, mockFetch, renderPage } from '@/test/render';
import SellerHomePage from './SellerHomePage';
import SellerOrdersPage from './SellerOrdersPage';
import SellerProductsPage from './SellerProductsPage';
import SellerStorePage from './SellerStorePage';

vi.setConfig({ testTimeout: 30_000 });
afterEach(() => vi.unstubAllGlobals());

const seller = me({ firstName: 'حسین', lastName: 'پارسا', roles: [{ role: 'seller', status: 'approved' }], activeRole: 'seller' });
const auth = () => fakeAuth({ user: seller });
const page = <T,>(items: T[]) => ({ items, total: items.length, page: 1, limit: 50 });
const callsTo = (fetch: ReturnType<typeof mockFetch>, method: string, path: string) =>
  fetch.mock.calls
    .filter(([u, i]) => (i?.method ?? 'GET') === method && new URL(String(u), 'http://x').pathname.endsWith(path))
    .map(([, i]) => (i?.body ? JSON.parse(String(i.body)) : undefined));

const store = { id: 's1', name: 'ورزش‌سرای پارس', slug: 'pars-sport', description: 'لوازم رزمی', provinceId: 'fars', cityId: 'fars-shiraz', cityName: 'شیراز', active: true, createdAt: '2026-11-01T00:00:00Z' };
const product = (over: object = {}) => ({
  id: 'p1', title: 'دستکش بوکس', slug: 'gloves', description: '', price: 1450000, category: 'تجهیزات', imageFileIds: [], inStock: true,
  seller: { name: store.name, slug: store.slug }, stock: 12, active: true, adminDisabled: false, sellerId: 'u1',
  createdAt: '2026-11-10T08:00:00.000Z', updatedAt: '2026-11-10T08:00:00.000Z', ...over,
});
const sellerOrder = (status: string, over: object = {}) => ({
  id: 'o1',
  number: '100007',
  items: [{ productId: 'p1', title: 'دستکش بوکس', price: 1450000, qty: 2, lineTotal: 2900000, sellerId: 'u1' }],
  part: { key: 'u1', sellerId: 'u1', store: null, subtotal: 2900000, status },
  shipping: { fullName: 'سارا محمدی', mobile: '09120000011', provinceId: 'fars', cityId: 'shiraz', address: 'شیراز، خیابان زند، پلاک ۴', postalCode: '7134567890' },
  paidAt: '2026-11-15T08:01:00.000Z',
  createdAt: '2026-11-15T08:00:00.000Z',
  ...over,
});

describe('SellerHomePage', () => {
  it('shows sales this month, parts to ship and settled income', async () => {
    mockFetch({
      'GET /seller/dashboard': () => ({ salesThisMonth: 2900000, toShip: 3, settledIncome: 1305000, awaitingDelivery: 0, productCount: 4 }),
      'GET /seller/store': () => store,
    });
    renderPage(<SellerHomePage />, { path: '/seller', auth: auth() });
    expect(await screen.findByText('۲٬۹۰۰٬۰۰۰ تومان')).toBeInTheDocument();
    expect(screen.getByText('فروش این ماه')).toBeInTheDocument();
    expect(screen.getByText('آمادهٔ ارسال')).toBeInTheDocument();
    expect(screen.getByText('۳')).toBeInTheDocument();
    expect(screen.getByText('۱٬۳۰۵٬۰۰۰ تومان')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /صفحهٔ فروشگاه/ })).toHaveAttribute('href', '/shop/store/pars-sport');
  });
});

describe('SellerProductsPage', () => {
  it('lists the seller’s products and creates one with the shared product form', async () => {
    const fetch = mockFetch({
      'GET /seller/products': () => page([product()]),
      'POST /seller/products': (b) => product({ id: 'p2', ...(b as object) }),
    });
    renderPage(<SellerProductsPage />, { path: '/seller/products', auth: auth() });
    expect(await screen.findByText('دستکش بوکس')).toBeInTheDocument();
    expect(screen.getByText('۱۲ عدد')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'محصول جدید' }));
    const dialog = await screen.findByRole('dialog');
    await userEvent.type(within(dialog).getByLabelText('عنوان'), 'ساق‌بند ووشو');
    await userEvent.type(within(dialog).getByLabelText('نامک (آدرس)'), 'shin-guard');
    await userEvent.type(within(dialog).getByLabelText('دسته'), 'تجهیزات');
    await userEvent.type(within(dialog).getByLabelText('قیمت'), '۵۶۰٬۰۰۰');
    await userEvent.type(within(dialog).getByLabelText('موجودی انبار'), '۲۰');
    await userEvent.click(within(dialog).getByRole('button', { name: 'ذخیرهٔ محصول' }));
    await waitFor(() => expect(callsTo(fetch, 'POST', '/seller/products')).toHaveLength(1));
    expect(callsTo(fetch, 'POST', '/seller/products')[0]).toMatchObject({ title: 'ساق‌بند ووشو', slug: 'shin-guard', price: 560000, stock: 20, active: true });
  });

  it('a product switched off by the admin says so and cannot be switched on', async () => {
    mockFetch({ 'GET /seller/products': () => page([product({ active: false, adminDisabled: true })]) });
    renderPage(<SellerProductsPage />, { path: '/seller/products', auth: auth() });
    expect(await screen.findByText('غیرفعال‌شده توسط مدیر')).toBeInTheDocument();
    expect(screen.getByRole('switch', { name: 'نمایش در فروشگاه' })).toBeDisabled();
  });
});

describe('SellerOrdersPage', () => {
  it('shows only the seller’s items and the shipping address; shipping needs a tracking code', async () => {
    let current = sellerOrder('processing');
    const fetch = mockFetch({
      'GET /seller/orders': () => page([current]),
      'POST /seller/orders/o1/ship': (b) => (current = sellerOrder('shipped', { part: { ...current.part, status: 'shipped', trackingCode: (b as { trackingCode: string }).trackingCode } })),
    });
    renderPage(<SellerOrdersPage />, { path: '/seller/orders', auth: auth() });
    expect(await screen.findByText('سفارش ۱۰۰۰۰۷')).toBeInTheDocument();
    expect(screen.getByText(/دستکش بوکس/)).toBeInTheDocument();
    expect(screen.getByText(/شیراز، خیابان زند، پلاک ۴/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'ثبت ارسال' }));
    const dialog = await screen.findByRole('dialog');
    await userEvent.click(within(dialog).getByRole('button', { name: 'ثبت ارسال' }));
    expect(await within(dialog).findByText('کد رهگیری را وارد کنید.')).toBeInTheDocument();
    expect(callsTo(fetch, 'POST', '/ship')).toHaveLength(0);
    await userEvent.type(within(dialog).getByLabelText('کد رهگیری مرسوله'), '۱۲۳۴۵');
    await userEvent.click(within(dialog).getByRole('button', { name: 'ثبت ارسال' }));
    await waitFor(() => expect(callsTo(fetch, 'POST', '/ship')).toEqual([{ trackingCode: '12345' }]));
  });

  it('filters by part status and cancels with a reason', async () => {
    const fetch = mockFetch({
      'GET /seller/orders': () => page([sellerOrder('paid')]),
      'POST /seller/orders/o1/cancel': () => sellerOrder('cancelled'),
    });
    renderPage(<SellerOrdersPage />, { path: '/seller/orders', auth: auth() });
    await screen.findByText('سفارش ۱۰۰۰۰۷');
    await userEvent.selectOptions(screen.getByLabelText('وضعیت'), 'shipped');
    await waitFor(() =>
      expect(fetch.mock.calls.some(([u]) => new URL(String(u), 'http://x').searchParams.get('status') === 'shipped')).toBe(true),
    );
    await userEvent.selectOptions(screen.getByLabelText('وضعیت'), '');
    await userEvent.click(await screen.findByRole('button', { name: 'لغو این سفارش' }));
    const dialog = await screen.findByRole('dialog');
    await userEvent.type(within(dialog).getByLabelText('دلیل لغو'), 'ناموجود در انبار');
    await userEvent.click(within(dialog).getByRole('button', { name: 'لغو و بازگشت وجه' }));
    await waitFor(() => expect(callsTo(fetch, 'POST', '/cancel')).toEqual([{ reason: 'ناموجود در انبار' }]));
  });
});

describe('SellerStorePage', () => {
  it('edits name and description; the address (slug) is shown but fixed', async () => {
    const fetch = mockFetch({
      'GET /seller/store': () => store,
      'PATCH /seller/store': (b) => ({ ...store, ...(b as object) }),
      'GET /reference/provinces': () => [{ id: 'fars', name: 'فارس' }],
      'GET /reference/provinces/fars/cities': () => [{ id: 'fars-shiraz', name: 'شیراز' }],
    });
    renderPage(<SellerStorePage />, { path: '/seller/store', auth: auth() });
    const name = await screen.findByLabelText('نام فروشگاه');
    expect(screen.getByText(/pars-sport/)).toBeInTheDocument();
    await userEvent.clear(name);
    await userEvent.type(name, 'پارس اسپرت');
    await userEvent.click(screen.getByRole('button', { name: 'ذخیرهٔ تغییرات' }));
    await waitFor(() => expect(callsTo(fetch, 'PATCH', '/seller/store')).toHaveLength(1));
    expect(callsTo(fetch, 'PATCH', '/seller/store')[0]).toMatchObject({ name: 'پارس اسپرت' });
    expect(callsTo(fetch, 'PATCH', '/seller/store')[0]).not.toHaveProperty('slug');
  });
});
