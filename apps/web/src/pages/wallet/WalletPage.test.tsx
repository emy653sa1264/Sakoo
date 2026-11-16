import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { apiError, fakeAuth, me, mockFetch, renderPage } from '@/test/render';
import WalletPage from './WalletPage';

const goToGateway = vi.fn();
vi.mock('@/features/commerce/redirect', () => ({ goToGateway: (u: string) => goToGateway(u) }));

const SHEBA = 'IR050170000000123456789012';
const user = me({ firstName: 'سارا', lastName: 'محمدی', roles: [{ role: 'student', status: 'approved' }], activeRole: 'student' });

const entries = [
  { id: 'e1', amount: 500000, balanceAfter: 500000, kind: 'topup', description: 'شارژ کیف پول سِکو', createdAt: '2026-11-15T08:00:00.000Z' },
  { id: 'e2', amount: -375000, balanceAfter: 125000, kind: 'shop_order', description: 'سفارش ۱۰۰۰۰۱', createdAt: '2026-11-16T08:00:00.000Z' },
];

function routes(over: Record<string, (b: unknown, u: URL) => unknown> = {}) {
  return mockFetch({
    'GET /wallet': () => ({ balance: 125000, currency: 'IRT' }),
    'GET /wallet/transactions': () => ({ items: [...entries].reverse(), total: 2, page: 1, limit: 50 }),
    'GET /wallet/withdrawals': () => ({
      items: [{ id: 'w1', amount: 60000, sheba: SHEBA, accountHolder: 'سارا محمدی', status: 'rejected', adminNote: 'نام صاحب حساب با شبا یکی نیست.', createdAt: '2026-11-10T08:00:00.000Z' }],
      total: 1,
      page: 1,
      limit: 50,
    }),
    ...over,
  });
}

const renderWallet = () => renderPage(<WalletPage />, { path: '/student/wallet', auth: fakeAuth({ user }) });

// Multi-step forms with popovers run slowly on a loaded machine.
vi.setConfig({ testTimeout: 30_000 });

afterEach(() => {
  vi.unstubAllGlobals();
  goToGateway.mockReset();
});

describe('WalletPage', () => {
  it('shows the balance and a ledger with Jalali dates and signed amounts', async () => {
    routes();
    renderWallet();
    expect(screen.getByRole('heading', { level: 1, name: 'کیف پول' })).toBeInTheDocument();
    expect(await screen.findByTestId('wallet-balance')).toHaveTextContent('۱۲۵٬۰۰۰');
    const ledger = screen.getByRole('region', { name: 'تراکنش‌ها' });
    expect(await within(ledger).findByText('سفارش ۱۰۰۰۰۱')).toBeInTheDocument();
    expect(within(ledger).getByText('\u2066−۳۷۵٬۰۰۰\u2069 تومان')).toBeInTheDocument();
    expect(within(ledger).getByText('\u2066+۵۰۰٬۰۰۰\u2069 تومان')).toBeInTheDocument();
    expect(within(ledger).getByText(/۲۵ آبان ۱۴۰۵/)).toBeInTheDocument();
  });

  it('filters the ledger by direction and kind', async () => {
    routes();
    renderWallet();
    const ledger = screen.getByRole('region', { name: 'تراکنش‌ها' });
    await within(ledger).findByText('سفارش ۱۰۰۰۰۱');
    await userEvent.click(within(ledger).getByRole('radio', { name: 'واریز' }));
    expect(within(ledger).queryByText('سفارش ۱۰۰۰۰۱')).not.toBeInTheDocument();
    expect(within(ledger).getByText('شارژ کیف پول سِکو')).toBeInTheDocument();
    await userEvent.click(within(ledger).getByRole('radio', { name: 'همه' }));
    await userEvent.selectOptions(within(ledger).getByLabelText('نوع تراکنش'), 'shop_order');
    expect(within(ledger).getByText('سفارش ۱۰۰۰۰۱')).toBeInTheDocument();
    expect(within(ledger).queryByText('شارژ کیف پول سِکو')).not.toBeInTheDocument();
  });

  it('tops up with a preset and redirects to the gateway', async () => {
    const fetch = routes({ 'POST /wallet/topup': () => ({ paymentId: 'p1', redirectUrl: '/api/v1/payments/mock-gateway/t1' }) });
    renderWallet();
    await userEvent.click(screen.getByRole('button', { name: '۲۰۰ هزار تومان' }));
    expect(screen.getByLabelText('مبلغ شارژ')).toHaveValue('۲۰۰٬۰۰۰');
    await userEvent.click(screen.getByRole('button', { name: /پرداخت و شارژ/ }));
    await waitFor(() => expect(goToGateway).toHaveBeenCalledWith('/api/v1/payments/mock-gateway/t1'));
    const post = fetch.mock.calls.find(([, i]) => i?.method === 'POST');
    expect(JSON.parse(String(post![1]!.body))).toEqual({ amount: 200000 });
  });

  it('rejects a top-up below the minimum without calling the API', async () => {
    const fetch = routes();
    renderWallet();
    await userEvent.type(screen.getByLabelText('مبلغ شارژ'), '۵۰۰۰');
    await userEvent.click(screen.getByRole('button', { name: /پرداخت و شارژ/ }));
    expect(await screen.findByText('حداقل مبلغ شارژ ۱۰٬۰۰۰ تومان است.')).toBeInTheDocument();
    expect(fetch.mock.calls.some(([, i]) => i?.method === 'POST')).toBe(false);
  });

  it('validates the Sheba with mod-97 and sends a normalized withdrawal', async () => {
    const fetch = routes({
      'POST /wallet/withdrawals': (b) => ({ id: 'w2', status: 'pending', createdAt: '2026-11-16T09:00:00.000Z', ...(b as object) }),
    });
    renderWallet();
    await screen.findByTestId('wallet-balance');
    const form = screen.getByRole('form', { name: 'درخواست برداشت' });
    await userEvent.type(within(form).getByLabelText('مبلغ برداشت'), '۶۰۰۰۰');
    await userEvent.type(within(form).getByLabelText('نام صاحب حساب'), 'سارا محمدی');
    await userEvent.type(within(form).getByLabelText('شماره شبا'), 'IR060170000000123456789012');
    await userEvent.click(within(form).getByRole('button', { name: 'ثبت درخواست برداشت' }));
    expect(await within(form).findByText(/شماره شبا معتبر نیست/)).toBeInTheDocument();
    expect(fetch.mock.calls.some(([, i]) => i?.method === 'POST')).toBe(false);

    const sheba = within(form).getByLabelText('شماره شبا');
    await userEvent.clear(sheba);
    await userEvent.type(sheba, 'ir ۰۵۰۱ ۷۰۰۰ ۰۰۰۰ ۱۲۳۴ ۵۶۷۸ ۹۰۱۲');
    await userEvent.click(within(form).getByRole('button', { name: 'ثبت درخواست برداشت' }));
    await waitFor(() => expect(fetch.mock.calls.some(([, i]) => i?.method === 'POST')).toBe(true));
    const post = fetch.mock.calls.find(([, i]) => i?.method === 'POST');
    expect(JSON.parse(String(post![1]!.body))).toEqual({ amount: 60000, sheba: SHEBA, accountHolder: 'سارا محمدی' });
  });

  it('blocks a withdrawal larger than the balance and lists past requests with the reason', async () => {
    routes();
    renderWallet();
    await screen.findByTestId('wallet-balance');
    expect(await screen.findByText('نام صاحب حساب با شبا یکی نیست.')).toBeInTheDocument();
    const form = screen.getByRole('form', { name: 'درخواست برداشت' });
    await userEvent.type(within(form).getByLabelText('مبلغ برداشت'), '900000');
    await userEvent.click(within(form).getByRole('button', { name: 'ثبت درخواست برداشت' }));
    expect(await within(form).findByText('مبلغ برداشت از موجودی بیشتر است.')).toBeInTheDocument();
  });

  it('shows the server message when a request fails', async () => {
    routes({ 'POST /wallet/topup': () => apiError(400, 'VALIDATION', 'مبلغ معتبر نیست.') });
    renderWallet();
    await userEvent.click(screen.getByRole('button', { name: '۱ میلیون تومان' }));
    await userEvent.click(screen.getByRole('button', { name: /پرداخت و شارژ/ }));
    expect(await screen.findByText('مبلغ معتبر نیست.')).toBeInTheDocument();
    expect(goToGateway).not.toHaveBeenCalled();
  });
});
