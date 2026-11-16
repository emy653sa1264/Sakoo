import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { apiError, fakeAuth, me, mockFetch, renderPage } from '@/test/render';
import StudentPaymentsPage from '@/pages/student/StudentPaymentsPage';
import ParentPaymentsPage from '@/pages/parent/ParentPaymentsPage';

const goToGateway = vi.fn();
vi.mock('@/features/commerce/redirect', () => ({ goToGateway: (u: string) => goToGateway(u) }));

afterEach(() => {
  vi.unstubAllGlobals();
  goToGateway.mockReset();
});

const row = (over: object = {}) => ({
  classId: 'c1',
  classTitle: 'کاراته نونهالان',
  coachId: 'k1',
  coachName: 'رضا کریمی',
  studentId: 's1',
  period: '1405-08',
  periodName: 'آبان ۱۴۰۵',
  current: true,
  amount: 450000,
  status: 'unpaid',
  ...over,
});

const student = fakeAuth({ user: me({ id: 's1', roles: [{ role: 'student', status: 'approved' }], activeRole: 'student' }) });
const parent = fakeAuth({ user: me({ id: 'p1', roles: [{ role: 'parent', status: 'approved' }], activeRole: 'parent' }) });

describe('StudentPaymentsPage (tuition)', () => {
  it('lists monthly fees and pays one from the wallet', async () => {
    let paid = false;
    const fetch = mockFetch({
      'GET /tuition': () => [row({ period: '1405-07', periodName: 'مهر ۱۴۰۵', current: false, status: 'paid', method: 'wallet', paidAt: '2026-10-05T08:00:00.000Z' }), row({ status: paid ? 'paid' : 'unpaid' })],
      'POST /tuition/pay': () => {
        paid = true;
        return { tuition: row({ status: 'paid' }), balance: 50000 };
      },
    });
    renderPage(<StudentPaymentsPage />, { path: '/student/payments', auth: student });
    expect(await screen.findByRole('heading', { level: 1, name: 'شهریه و پرداخت‌ها' })).toBeInTheDocument();
    const due = await screen.findByRole('article', { name: /آبان ۱۴۰۵/ });
    expect(within(due).getByText('۴۵۰٬۰۰۰ تومان')).toBeInTheDocument();
    expect(within(screen.getByRole('article', { name: /مهر ۱۴۰۵/ })).getByText('پرداخت‌شده')).toBeInTheDocument();
    await userEvent.click(within(due).getByRole('button', { name: 'پرداخت از کیف پول' }));
    const post = await waitFor(() => {
      const c = fetch.mock.calls.find(([u, i]) => String(u).endsWith('/tuition/pay') && i?.method === 'POST');
      expect(c).toBeDefined();
      return c!;
    });
    expect(JSON.parse(String(post[1]!.body))).toEqual({ classId: 'c1', period: '1405-08', payWith: 'wallet' });
    await waitFor(() => expect(within(screen.getByRole('article', { name: /آبان ۱۴۰۵/ })).getByText('پرداخت‌شده')).toBeInTheDocument());
  });

  it('sends the online payment to the gateway and shows a short-balance error', async () => {
    mockFetch({
      'GET /tuition': () => [row()],
      'POST /tuition/pay': (b) =>
        (b as { payWith: string }).payWith === 'wallet'
          ? apiError(402, 'INSUFFICIENT_BALANCE', 'موجودی کیف پول کافی نیست.')
          : { tuition: row(), paymentId: 'pay1', redirectUrl: '/api/v1/payments/mock-gateway/t9' },
    });
    renderPage(<StudentPaymentsPage />, { path: '/student/payments', auth: student });
    const due = await screen.findByRole('article', { name: /آبان ۱۴۰۵/ });
    await userEvent.click(within(due).getByRole('button', { name: 'پرداخت از کیف پول' }));
    expect(await screen.findByText('موجودی کیف پول کافی نیست.')).toBeInTheDocument();
    await userEvent.click(within(due).getByRole('button', { name: 'پرداخت آنلاین' }));
    await waitFor(() => expect(goToGateway).toHaveBeenCalledWith('/api/v1/payments/mock-gateway/t9'));
  });

  it('shows the API period name with Persian digits', async () => {
    mockFetch({ 'GET /tuition': () => [row({ periodName: 'آبان 1405' })] });
    renderPage(<StudentPaymentsPage />, { path: '/student/payments', auth: student });
    const due = await screen.findByRole('article', { name: /آبان ۱۴۰۵/ });
    expect(within(due).getByText('آبان ۱۴۰۵ · مربی: رضا کریمی')).toBeInTheDocument();
  });

  it('explains when there is nothing to pay', async () => {
    mockFetch({ 'GET /tuition': () => [] });
    renderPage(<StudentPaymentsPage />, { path: '/student/payments', auth: student });
    expect(await screen.findByText('شهریه‌ای برای پرداخت نیست')).toBeInTheDocument();
  });
});

describe('ParentPaymentsPage (tuition)', () => {
  it('pays the selected child fee with studentId', async () => {
    const fetch = mockFetch({
      'GET /parent/children': () => [{ id: 's1', name: 'سارا محمدی' }],
      'GET /tuition': (_b, url) => (url.searchParams.get('studentId') === 's1' ? [row()] : []),
      'POST /tuition/pay': () => ({ tuition: row({ status: 'paid' }), balance: 0 }),
    });
    renderPage(<ParentPaymentsPage />, { path: '/parent/payments', auth: parent });
    const due = await screen.findByRole('article', { name: /آبان ۱۴۰۵/ });
    await userEvent.click(within(due).getByRole('button', { name: 'پرداخت از کیف پول' }));
    await waitFor(() => {
      const c = fetch.mock.calls.find(([u, i]) => String(u).endsWith('/tuition/pay') && i?.method === 'POST');
      expect(JSON.parse(String(c![1]!.body))).toEqual({ classId: 'c1', studentId: 's1', period: '1405-08', payWith: 'wallet' });
    });
  });
});
