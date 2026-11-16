import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { cart } from '@/features/commerce/cart';
import { apiError, fakeAuth, me, mockFetch, renderPage } from '@/test/render';
import CartPage from './CartPage';
import OrderPage from './OrderPage';
import ProductPage from './ProductPage';
import ShopPage from './ShopPage';

const goToGateway = vi.fn();
vi.mock('@/features/commerce/redirect', () => ({ goToGateway: (u: string) => goToGateway(u) }));

const user = me({ firstName: 'سارا', lastName: 'محمدی', mobile: '09120000011', roles: [{ role: 'student', status: 'approved' }], activeRole: 'student' });
const signedIn = () => fakeAuth({ user });

const belt = { id: 'p1', title: 'کمربند مشکی تکواندو', slug: 'black-belt', description: 'گلدوزی‌شده', price: 380000, category: 'کمربند', imageFileIds: [], inStock: true };
const dobok = { id: 'p2', title: 'دوبوک تمرینی', slug: 'dobok', description: 'نخی', price: 1250000, category: 'لباس', imageFileIds: [], inStock: false };

const order = (over: object = {}) => ({
  id: 'o1',
  number: 100001,
  items: [{ productId: 'p1', title: belt.title, price: 380000, qty: 2, lineTotal: 760000 }],
  total: 760000,
  status: 'paid',
  payWith: 'wallet',
  shipping: { fullName: 'سارا محمدی', mobile: '09120000011', provinceId: 'fars', cityId: 'shiraz', address: 'شیراز، خیابان زند، کوچه ۱۲', postalCode: '7134567890' },
  history: [
    { status: 'pending_payment', at: '2026-11-15T08:00:00.000Z' },
    { status: 'paid', at: '2026-11-15T08:01:00.000Z' },
  ],
  createdAt: '2026-11-15T08:00:00.000Z',
  ...over,
});

const reference = {
  'GET /reference/provinces': () => [{ id: 'fars', name: 'فارس' }, { id: 'tehran', name: 'تهران' }],
  'GET /reference/provinces/fars/cities': () => [{ id: 'shiraz', name: 'شیراز' }],
};

beforeEach(() => cart.clear());
afterEach(() => {
  vi.unstubAllGlobals();
  goToGateway.mockReset();
});

describe('ShopPage', () => {
  it('lists products with categories and filters by category', async () => {
    const fetch = mockFetch({
      'GET /shop/products': (_b, u) => {
        const cat = u.searchParams.get('category');
        const items = cat ? [belt, dobok].filter((p) => p.category === cat) : [belt, dobok];
        return { items, total: items.length, page: 1, limit: 48, categories: ['کمربند', 'لباس'] };
      },
    });
    renderPage(<ShopPage />, { path: '/shop' });
    expect(await screen.findByText('کمربند مشکی تکواندو')).toBeInTheDocument();
    expect(screen.getByText('۳۸۰٬۰۰۰ تومان')).toBeInTheDocument();
    expect(screen.getByText('ناموجود')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'لباس' }));
    await waitFor(() => expect(screen.queryByText('کمربند مشکی تکواندو')).not.toBeInTheDocument());
    expect(fetch.mock.calls.some(([u]) => new URL(String(u), 'http://x').searchParams.get('category') === 'لباس')).toBe(true);
  });

  it('adds an in-stock product to the cart', async () => {
    mockFetch({ 'GET /shop/products': () => ({ items: [belt, dobok], total: 2, page: 1, limit: 48, categories: [] }) });
    renderPage(<ShopPage />, { path: '/shop' });
    await userEvent.click(await screen.findByRole('button', { name: 'افزودن کمربند مشکی تکواندو به سبد' }));
    expect(screen.getByRole('link', { name: /سبد خرید/ })).toHaveTextContent('۱');
    expect(screen.getByRole('button', { name: 'افزودن دوبوک تمرینی به سبد' })).toBeDisabled();
  });
});

describe('ProductPage', () => {
  it('shows details and adds the chosen quantity', async () => {
    mockFetch({ 'GET /shop/products/black-belt': () => belt });
    renderPage(<ProductPage />, { path: '/shop/black-belt', pattern: '/shop/:slug' });
    expect(await screen.findByRole('heading', { level: 1, name: 'کمربند مشکی تکواندو' })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'افزایش تعداد' }));
    await userEvent.click(screen.getByRole('button', { name: /افزودن به سبد/ }));
    expect(cart.get()[0]).toMatchObject({ productId: 'p1', qty: 2 });
  });
});

async function fillShipping() {
  await userEvent.clear(screen.getByLabelText('نام و نام خانوادگی گیرنده'));
  await userEvent.type(screen.getByLabelText('نام و نام خانوادگی گیرنده'), 'سارا محمدی');
  await userEvent.clear(screen.getByLabelText('موبایل گیرنده'));
  await userEvent.type(screen.getByLabelText('موبایل گیرنده'), '۰۹۱۲۰۰۰۰۰۱۱');
  await userEvent.click(screen.getByRole('combobox', { name: 'استان' }));
  await userEvent.click(await screen.findByRole('option', { name: 'فارس' }));
  await userEvent.click(screen.getByRole('combobox', { name: 'شهر' }));
  await userEvent.click(await screen.findByRole('option', { name: 'شیراز' }));
  await userEvent.type(screen.getByLabelText('نشانی کامل'), 'شیراز، خیابان زند، کوچه ۱۲');
  await userEvent.type(screen.getByLabelText('کد پستی'), '۷۱۳۴۵۶۷۸۹۰');
}

describe('CartPage', () => {
  it('asks anonymous visitors to sign in before ordering', async () => {
    cart.add(belt);
    mockFetch({});
    renderPage(<CartPage />, { path: '/shop/cart' });
    expect(screen.getByText('کمربند مشکی تکواندو')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'ورود و ادامهٔ خرید' })).toHaveAttribute('href', '/login?next=%2Fshop%2Fcart');
  });

  it('places a wallet order with normalized shipping and opens the order', async () => {
    cart.add(belt, 2);
    const fetch = mockFetch({
      ...reference,
      'GET /wallet': () => ({ balance: 900000, currency: 'IRT' }),
      'POST /shop/orders': () => ({ order: order() }),
    });
    renderPage(<CartPage />, { path: '/shop/cart', auth: signedIn() });
    expect(screen.getByTestId('cart-total')).toHaveTextContent('۷۶۰٬۰۰۰ تومان');
    await fillShipping();
    expect(await screen.findByText(/موجودی: ۹۰۰٬۰۰۰ تومان/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: /ثبت سفارش و پرداخت/ }));
    expect(await screen.findByTestId('where')).toHaveTextContent('/shop/orders/o1');
    const post = fetch.mock.calls.find(([, i]) => i?.method === 'POST');
    expect(JSON.parse(String(post![1]!.body))).toEqual({
      items: [{ productId: 'p1', qty: 2 }],
      payWith: 'wallet',
      shipping: { fullName: 'سارا محمدی', mobile: '09120000011', provinceId: 'fars', cityId: 'shiraz', address: 'شیراز، خیابان زند، کوچه ۱۲', postalCode: '7134567890' },
    });
    expect(cart.get()).toEqual([]);
  });

  it('pays by gateway and redirects', async () => {
    cart.add(belt);
    mockFetch({
      ...reference,
      'GET /wallet': () => ({ balance: 0, currency: 'IRT' }),
      'POST /shop/orders': () => ({ order: order({ status: 'pending_payment', payWith: 'gateway' }), redirectUrl: '/api/v1/payments/mock-gateway/t9' }),
    });
    renderPage(<CartPage />, { path: '/shop/cart', auth: signedIn() });
    await fillShipping();
    await userEvent.click(screen.getByRole('radio', { name: /درگاه بانکی/ }));
    await userEvent.click(screen.getByRole('button', { name: /ثبت سفارش و پرداخت/ }));
    await waitFor(() => expect(goToGateway).toHaveBeenCalledWith('/api/v1/payments/mock-gateway/t9'));
  });

  it('validates shipping fields in the browser', async () => {
    cart.add(belt);
    const fetch = mockFetch({ ...reference, 'GET /wallet': () => ({ balance: 0, currency: 'IRT' }) });
    renderPage(<CartPage />, { path: '/shop/cart', auth: signedIn() });
    await userEvent.click(screen.getByRole('button', { name: /ثبت سفارش و پرداخت/ }));
    expect(await screen.findByText('استان را انتخاب کنید.')).toBeInTheDocument();
    expect(screen.getByText('کد پستی ۱۰ رقم است.')).toBeInTheDocument();
    expect(fetch.mock.calls.some(([, i]) => i?.method === 'POST')).toBe(false);
  });

  it('shows the insufficient-balance message from the server', async () => {
    cart.add(belt);
    mockFetch({
      ...reference,
      'GET /wallet': () => ({ balance: 1000000, currency: 'IRT' }),
      'POST /shop/orders': () => apiError(402, 'INSUFFICIENT_BALANCE', 'موجودی کیف پول کافی نیست.'),
    });
    renderPage(<CartPage />, { path: '/shop/cart', auth: signedIn() });
    await fillShipping();
    await userEvent.click(screen.getByRole('button', { name: /ثبت سفارش و پرداخت/ }));
    expect(await screen.findByText('موجودی کیف پول کافی نیست.')).toBeInTheDocument();
  });
});

describe('OrderPage', () => {
  it('shows the status timeline and shipping', async () => {
    mockFetch({ ...reference, 'GET /shop/orders/o1': () => order() });
    renderPage(<OrderPage />, { path: '/shop/orders/o1', pattern: '/shop/orders/:id', auth: signedIn() });
    expect(await screen.findByRole('heading', { level: 1, name: 'سفارش ۱۰۰۰۰۱' })).toBeInTheDocument();
    const timeline = screen.getByRole('list', { name: 'مراحل سفارش' });
    const steps = within(timeline).getAllByRole('listitem');
    expect(steps.map((s) => s.getAttribute('data-state'))).toEqual(['done', 'current', 'todo', 'todo', 'todo']);
    expect(await screen.findByText(/فارس، شیراز/)).toBeInTheDocument();
  });

  it('lets the owner pay or cancel a pending order', async () => {
    let status = 'pending_payment';
    const fetch = mockFetch({
      ...reference,
      'GET /wallet': () => ({ balance: 2000000, currency: 'IRT' }),
      'GET /shop/orders/o1': () => order({ status, history: [{ status: 'pending_payment', at: '2026-11-15T08:00:00.000Z' }] }),
      'POST /shop/orders/o1/pay': () => {
        status = 'paid';
        return { order: order() };
      },
    });
    renderPage(<OrderPage />, { path: '/shop/orders/o1', pattern: '/shop/orders/:id', auth: signedIn() });
    await userEvent.click(await screen.findByRole('button', { name: 'پرداخت از کیف پول' }));
    await waitFor(() => expect(fetch.mock.calls.some(([u, i]) => i?.method === 'POST' && String(u).endsWith('/shop/orders/o1/pay'))).toBe(true));
    expect(await screen.findByText('پرداخت شد', { selector: 'span' })).toBeInTheDocument();
  });
});
