import { screen } from '@testing-library/react';
import { fakeAuth, me, mockFetch, renderPage } from '@/test/render';
import PaymentResultPage from './PaymentResultPage';

const user = me({ roles: [{ role: 'student', status: 'approved' }], activeRole: 'student' });
const payment = (over: object = {}) => ({
  id: 'p1',
  purpose: 'wallet_topup',
  amount: 200000,
  status: 'paid',
  gateway: 'zibal',
  description: 'شارژ کیف پول سِکو',
  refNumber: '778899',
  paidAt: '2026-11-16T08:00:00.000Z',
  createdAt: '2026-11-16T07:59:00.000Z',
  ...over,
});
const at = (qs: string) => renderPage(<PaymentResultPage />, { path: `/payments/result?${qs}`, pattern: '/payments/result', auth: fakeAuth({ user }) });

afterEach(() => vi.unstubAllGlobals());

describe('PaymentResultPage', () => {
  it('confirms a successful top-up with the server and links back to the wallet', async () => {
    mockFetch({ 'GET /payments/p1': () => payment() });
    const { client } = at('paymentId=p1&status=paid&purpose=wallet_topup');
    const spy = vi.spyOn(client, 'invalidateQueries');
    expect(await screen.findByRole('heading', { level: 1, name: 'پرداخت موفق' })).toBeInTheDocument();
    expect(screen.getByText('۲۰۰٬۰۰۰ تومان')).toBeInTheDocument();
    expect(screen.getByText('۷۷۸۸۹۹')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'رفتن به کیف پول' })).toHaveAttribute('href', '/student/wallet');
    expect(spy).toHaveBeenCalledWith({ queryKey: ['wallet'] });
  });

  it('trusts the server over the query string', async () => {
    mockFetch({ 'GET /payments/p1': () => payment({ status: 'failed', refNumber: undefined }) });
    at('paymentId=p1&status=paid&purpose=wallet_topup');
    expect(await screen.findByRole('heading', { level: 1, name: 'پرداخت ناموفق' })).toBeInTheDocument();
  });

  it('links a failed shop payment back to its order', async () => {
    mockFetch({ 'GET /payments/p2': () => payment({ id: 'p2', purpose: 'shop_order', refId: 'o1', status: 'failed' }) });
    at('paymentId=p2&status=failed&purpose=shop_order');
    expect(await screen.findByRole('heading', { level: 1, name: 'پرداخت ناموفق' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'مشاهدهٔ سفارش و پرداخت دوباره' })).toHaveAttribute('href', '/shop/orders/o1');
  });

  it('links a tuition payment back to the payments page and refreshes tuition', async () => {
    mockFetch({ 'GET /payments/p3': () => payment({ id: 'p3', purpose: 'tuition', refId: 't1' }) });
    const { client } = at('paymentId=p3&status=paid&purpose=tuition');
    const spy = vi.spyOn(client, 'invalidateQueries');
    expect(await screen.findByRole('heading', { level: 1, name: 'پرداخت موفق' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'مشاهدهٔ شهریه‌ها' })).toHaveAttribute('href', '/student/payments');
    expect(spy).toHaveBeenCalledWith({ queryKey: ['tuition'] });
  });

  it('sends a club fee to the join step of the club named on the payment', async () => {
    mockFetch({ 'GET /payments/p5': () => payment({ id: 'p5', purpose: 'club_fee', refId: 'm1', clubSlug: '180' }) });
    at('paymentId=p5&status=paid&purpose=club_fee&club=180');
    expect(await screen.findByRole('link', { name: 'ادامهٔ عضویت در کلوب' })).toHaveAttribute('href', '/professional-clubs/180/join');
  });

  it('an expired club fee goes back to the join step to pay again', async () => {
    mockFetch({ 'GET /payments/p6': () => payment({ id: 'p6', purpose: 'club_fee', refId: 'm1', clubSlug: '180', status: 'expired' }) });
    at('paymentId=p6&status=expired&purpose=club_fee&club=180');
    expect(await screen.findByRole('link', { name: 'پرداخت دوباره' })).toHaveAttribute('href', '/professional-clubs/180/join');
  });

  it('sends a paid club fee on to the video step via my clubs', async () => {
    mockFetch({ 'GET /payments/p4': () => payment({ id: 'p4', purpose: 'club_fee', refId: 'm1' }) });
    const { client } = at('paymentId=p4&status=paid&purpose=club_fee');
    const spy = vi.spyOn(client, 'invalidateQueries');
    expect(await screen.findByRole('heading', { level: 1, name: 'پرداخت موفق' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'ادامهٔ عضویت در کلوب' })).toHaveAttribute('href', '/student/clubs');
    expect(spy).toHaveBeenCalledWith({ queryKey: ['pro-clubs'] });
  });

  it('reports an expired payment as unsuccessful instead of waiting on the bank', async () => {
    mockFetch({ 'GET /payments/p5': () => payment({ id: 'p5', status: 'expired', refNumber: undefined }) });
    at('paymentId=p5&status=expired&purpose=wallet_topup');
    expect(await screen.findByRole('heading', { level: 1, name: 'مهلت پرداخت تمام شد' })).toBeInTheDocument();
  });

  it('explains a missing payment id', () => {
    mockFetch({});
    at('');
    expect(screen.getByRole('heading', { level: 1, name: 'پرداختی پیدا نشد' })).toBeInTheDocument();
  });
});
