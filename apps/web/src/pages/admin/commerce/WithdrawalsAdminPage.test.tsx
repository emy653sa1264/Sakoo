import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { fakeAuth, mockFetch, renderPage } from '@/test/render';
import { admin } from '../test-utils';
import WithdrawalsAdminPage from './WithdrawalsAdminPage';

vi.setConfig({ testTimeout: 30_000 });
beforeAll(() => {
  URL.createObjectURL ??= () => 'blob:x';
  URL.revokeObjectURL ??= () => {};
});
afterEach(() => vi.unstubAllGlobals());

const w = (over: object = {}) => ({
  id: 'w1',
  amount: 250000,
  sheba: 'IR050170000000123456789012',
  accountHolder: 'سارا محمدی',
  status: 'pending',
  createdAt: '2026-11-16T08:00:00.000Z',
  user: { id: 'u1', mobile: '09120000011', name: 'سارا محمدی' },
  ...over,
});
const page = <T,>(items: T[], extra: object = {}) => ({ items, total: items.length, page: 1, limit: 100, ...extra });
const auth = () => fakeAuth({ user: admin });
const posts = (fetch: ReturnType<typeof mockFetch>) =>
  fetch.mock.calls.filter(([, i]) => i?.method === 'POST').map(([u, i]) => ({ path: new URL(String(u), 'http://x').pathname, body: i?.body ? JSON.parse(String(i.body)) : undefined }));

describe('WithdrawalsAdminPage', () => {
  it('lists pending requests and approves one with a bank reference', async () => {
    let status = 'pending';
    const fetch = mockFetch({
      'GET /admin/withdrawals': (_b, u) => page(u.searchParams.get('status') === status || !u.searchParams.get('status') ? [w({ status })] : []),
      'POST /admin/withdrawals/w1/approve': () => {
        status = 'approved';
        return w({ status });
      },
    });
    renderPage(<WithdrawalsAdminPage />, { path: '/admin/withdrawals', auth: auth() });
    expect(screen.getByRole('heading', { level: 1, name: 'برداشت‌ها و کیف پول‌ها' })).toBeInTheDocument();
    const row = await screen.findByRole('row', { name: /سارا محمدی/ });
    expect(within(row).getByText('۲۵۰٬۰۰۰ تومان')).toBeInTheDocument();
    await userEvent.click(within(row).getByRole('button', { name: 'تأیید و واریز' }));
    const dialog = await screen.findByRole('dialog');
    await userEvent.type(within(dialog).getByLabelText(/کد پیگیری بانک/), 'TRX-۱۲۳');
    await userEvent.click(within(dialog).getByRole('button', { name: 'ثبت واریز' }));
    await waitFor(() => expect(posts(fetch)).toEqual([{ path: '/api/v1/admin/withdrawals/w1/approve', body: { bankRef: 'TRX-123' } }]));
  });

  it('requires a 10-character reason to reject', async () => {
    const fetch = mockFetch({
      'GET /admin/withdrawals': () => page([w()]),
      'POST /admin/withdrawals/w1/reject': () => w({ status: 'rejected' }),
    });
    renderPage(<WithdrawalsAdminPage />, { path: '/admin/withdrawals', auth: auth() });
    const row = await screen.findByRole('row', { name: /سارا محمدی/ });
    await userEvent.click(within(row).getByRole('button', { name: 'رد' }));
    const dialog = await screen.findByRole('dialog');
    const submit = within(dialog).getByRole('button', { name: 'رد درخواست' });
    await userEvent.type(within(dialog).getByLabelText('دلیل رد'), 'شبا غلط');
    expect(submit).toBeDisabled();
    await userEvent.type(within(dialog).getByLabelText('دلیل رد'), ' است و نام یکی نیست');
    await userEvent.click(submit);
    await waitFor(() => expect(posts(fetch)[0]).toEqual({ path: '/api/v1/admin/withdrawals/w1/reject', body: { reason: 'شبا غلط است و نام یکی نیست' } }));
  });

  it('shows all wallets with the platform total and opens a user ledger', async () => {
    mockFetch({
      'GET /admin/wallets': () => page([{ userId: 'u1', mobile: '09120000011', name: 'سارا محمدی', balance: 125000, updatedAt: '2026-11-16T08:00:00.000Z' }], { totalBalance: 4_500_000 }),
      'GET /admin/wallets/u1/transactions': () =>
        page([{ id: 'e1', amount: 125000, balanceAfter: 125000, kind: 'topup', description: 'شارژ کیف پول سِکو', createdAt: '2026-11-16T08:00:00.000Z' }], {
          user: { id: 'u1', mobile: '09120000011', name: 'سارا محمدی' },
          balance: 125000,
        }),
    });
    renderPage(<WithdrawalsAdminPage />, { path: '/admin/withdrawals?tab=wallets', auth: auth() });
    expect(await screen.findByText('۴٬۵۰۰٬۰۰۰ تومان')).toBeInTheDocument();
    await userEvent.click(await screen.findByRole('button', { name: /دفتر سارا محمدی/ }));
    const dialog = await screen.findByRole('dialog');
    expect(await within(dialog).findByText('شارژ کیف پول سِکو')).toBeInTheDocument();
  });

  it('filters the platform ledger by kind', async () => {
    const fetch = mockFetch({
      'GET /admin/wallet-transactions': () =>
        page([{ id: 'e1', userId: 'u1', user: { id: 'u1', mobile: '09120000011', name: 'سارا محمدی' }, amount: -375000, balanceAfter: 0, kind: 'shop_order', description: 'خرید از فروشگاه', createdAt: '2026-11-16T08:00:00.000Z' }]),
    });
    renderPage(<WithdrawalsAdminPage />, { path: '/admin/withdrawals?tab=ledger', auth: auth() });
    expect(await screen.findByText('خرید از فروشگاه')).toBeInTheDocument();
    await userEvent.selectOptions(screen.getByLabelText('نوع تراکنش'), 'shop_order');
    await waitFor(() => expect(fetch.mock.calls.some(([u]) => String(u).includes('kind=shop_order'))).toBe(true));
  });
});
