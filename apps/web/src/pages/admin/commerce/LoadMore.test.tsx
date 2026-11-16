import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { calls, json, mockApi, renderWithProviders } from '../test-utils';
import BlogAdminPage from './BlogAdminPage';
import ShopAdminPage from './ShopAdminPage';
import WithdrawalsAdminPage from './WithdrawalsAdminPage';

vi.setConfig({ testTimeout: 30_000 });
beforeAll(() => {
  URL.createObjectURL ??= () => 'blob:x';
  URL.revokeObjectURL ??= () => {};
});
afterEach(() => vi.unstubAllGlobals());

/** A paged endpoint with `total` rows; each row comes from `make(i)`. */
const paged = (path: string, total: number, make: (i: number) => object) => (u: URL) => {
  if (u.pathname !== `/api/v1${path}`) return undefined;
  const page = Number(u.searchParams.get('page') ?? 1);
  const limit = Number(u.searchParams.get('limit') ?? 20);
  const items = Array.from({ length: Math.max(0, Math.min(limit, total - (page - 1) * limit)) }, (_, k) => make((page - 1) * limit + k));
  return json(200, { items, total, page, limit });
};

const withdrawal = (i: number) => ({
  id: `w${i}`,
  amount: 100_000 + i,
  sheba: 'IR050170000000123456789012',
  accountHolder: `صاحب ${i}`,
  status: 'pending',
  createdAt: '2026-11-16T08:00:00.000Z',
  user: { id: `u${i}`, mobile: '09120000011', name: `کاربر شماره ${i}` },
});

const post = (i: number) => ({
  id: `b${i}`,
  title: `مطلب شماره ${i}`,
  slug: `p-${i}`,
  excerpt: '',
  body: 'متن',
  category: 'سلامت',
  tags: [],
  published: true,
  createdAt: '2026-11-09T08:00:00.000Z',
  updatedAt: '2026-11-09T08:00:00.000Z',
});

const product = (i: number) => ({
  id: `p${i}`,
  title: `محصول شماره ${i}`,
  slug: `pr-${i}`,
  description: '',
  price: 100_000,
  category: 'تجهیزات',
  imageFileIds: [],
  stock: 3,
  active: true,
  createdAt: '2026-11-09T08:00:00.000Z',
  updatedAt: '2026-11-09T08:00:00.000Z',
});

describe('admin lists load past the first page', () => {
  it('withdrawal requests', async () => {
    const fn = mockApi(paged('/admin/withdrawals', 75, withdrawal));
    renderWithProviders(<WithdrawalsAdminPage />, '/admin/withdrawals');
    expect(await screen.findByText('کاربر شماره 0')).toBeInTheDocument();
    expect(screen.queryByText('کاربر شماره 60')).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: /نمایش بیشتر/ }));
    expect(await screen.findByText('کاربر شماره 74')).toBeInTheDocument();
    expect(calls(fn).some((c) => c.url.pathname === '/api/v1/admin/withdrawals' && c.url.searchParams.get('page') === '2')).toBe(true);
    await waitFor(() => expect(screen.queryByRole('button', { name: /نمایش بیشتر/ })).not.toBeInTheDocument());
  });

  it('blog posts', async () => {
    mockApi(paged('/admin/blog/posts', 60, post));
    renderWithProviders(<BlogAdminPage />, '/admin/blog');
    expect(await screen.findByText('مطلب شماره 0')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: /نمایش بیشتر/ }));
    expect(await screen.findByText('مطلب شماره 59')).toBeInTheDocument();
  });

  it('shop products', async () => {
    mockApi(paged('/admin/shop/products', 55, product));
    renderWithProviders(<ShopAdminPage />, '/admin/shop');
    expect(await screen.findByText('محصول شماره 0')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: /نمایش بیشتر/ }));
    expect(await screen.findByText('محصول شماره 54')).toBeInTheDocument();
  });
});
