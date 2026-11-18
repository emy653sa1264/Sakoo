import { fireEvent, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { mockFetch, renderPage } from '@/test/render';
import AdminCouponsPage from './AdminCouponsPage';

vi.setConfig({ testTimeout: 30_000 });
afterEach(() => vi.unstubAllGlobals());

const future = new Date(Date.now() + 30 * 86_400_000).toISOString();
const past = new Date(Date.now() - 86_400_000).toISOString();
const coupon = (over: object = {}) => ({
  id: 'c1', code: 'AZAR20', campaignName: 'جشنواره آذر', discountType: 'percentage', discountValue: 20, minimumBookingAmount: null,
  maximumDiscountAmount: 50000, startAt: past, expiresAt: future, totalUsageLimit: 500, perCustomerLimit: 1, applicableServices: ['space_booking'],
  applicableSportIds: [], applicableSpaceIds: [], eligibleCustomerIds: [], allowStacking: false, status: 'active', usedCount: 184, createdAt: past, ...over,
});
const page = (items: object[]) => ({ items, total: items.length, page: 1, pageSize: 50 });
const base = { 'GET /reference/disciplines': () => [{ id: 'boxing', name: 'بوکس' }] };

describe('AdminCouponsPage list', () => {
  it('shows usage bar, status pills, unlimited sign, and dims spent rows', async () => {
    mockFetch({
      ...base,
      'GET /admin/coupons': () => page([
        coupon(),
        coupon({ id: 'c2', code: 'SEKO020', campaignName: 'خوش‌آمد', totalUsageLimit: null, usedCount: 96 }),
        coupon({ id: 'c3', code: 'VIP7', campaignName: 'مشتری ویژه', status: 'paused', usedCount: 0, totalUsageLimit: 1 }),
        coupon({ id: 'c4', code: 'MEHR15', campaignName: 'مهر', status: 'expired', usedCount: 300, totalUsageLimit: 300, expiresAt: past }),
      ]),
    });
    renderPage(<AdminCouponsPage />, { path: '/admin/coupons' });
    expect(await screen.findByText('۱۸۴ / ۵۰۰')).toBeInTheDocument();
    expect(screen.getByText('۹۶ / ∞')).toBeInTheDocument();
    expect(screen.getAllByText('فعال', { selector: '[data-slot="status"]' })).toHaveLength(2);
    expect(screen.getByText('متوقف', { selector: '[data-slot="status"]' })).toBeInTheDocument();
    expect(screen.getByText('منقضی', { selector: '[data-slot="status"]' })).toBeInTheDocument();
    const rowOf = (code: string) => screen.getByText(code).closest('tr')!;
    expect(rowOf('MEHR15')).toHaveAttribute('data-dimmed', 'true');
    expect(rowOf('AZAR20')).toHaveAttribute('data-dimmed', 'false');
    expect(rowOf('SEKO020')).toHaveAttribute('data-dimmed', 'false');
  });

  it('per-row copy button copies the code', async () => {
    mockFetch({ ...base, 'GET /admin/coupons': () => page([coupon()]) });
    const user = userEvent.setup();
    renderPage(<AdminCouponsPage />, { path: '/admin/coupons' });
    await user.click(await screen.findByRole('button', { name: 'کپی کد AZAR20' }));
    expect(await navigator.clipboard.readText()).toBe('AZAR20');
  });

  it('pause and activate call the endpoints', async () => {
    const calls: string[] = [];
    let items = [coupon(), coupon({ id: 'c3', code: 'VIP7', status: 'paused' })];
    mockFetch({
      ...base,
      'GET /admin/coupons': () => page(items),
      'POST /admin/coupons/c1/pause': () => { calls.push('pause'); items = [coupon({ status: 'paused' }), items[1]!]; return items[0]; },
      'POST /admin/coupons/c3/activate': () => { calls.push('activate'); return coupon({ id: 'c3', status: 'active' }); },
    });
    const user = userEvent.setup();
    renderPage(<AdminCouponsPage />, { path: '/admin/coupons' });
    await user.click(await screen.findByRole('button', { name: 'توقف AZAR20' }));
    await user.click(await screen.findByRole('button', { name: 'فعال‌سازی VIP7' }));
    await waitFor(() => expect(calls).toEqual(['pause', 'activate']));
  });
});

describe('CouponForm', () => {
  const open = async (routes: Record<string, (b: unknown) => unknown> = {}) => {
    mockFetch({ ...base, 'GET /admin/coupons': () => page([]), ...routes });
    const user = userEvent.setup();
    renderPage(<AdminCouponsPage />, { path: '/admin/coupons' });
    await user.click(await screen.findByRole('button', { name: /کوپن جدید/ }));
    return user;
  };

  it('marks required fields and blocks an empty submit', async () => {
    const posted: unknown[] = [];
    const user = await open({ 'POST /admin/coupons': (b) => (posted.push(b), coupon()) });
    for (const n of [/نام کمپین/, /^کد/, /مقدار/]) expect(screen.getByLabelText(n)).toHaveAttribute('aria-required', 'true');
    await user.click(screen.getByRole('button', { name: 'فعال‌سازی' }));
    expect(await screen.findAllByRole('alert')).not.toHaveLength(0);
    expect(posted).toEqual([]);
  });

  it('rejects a percentage above 100', async () => {
    const posted: unknown[] = [];
    const user = await open({ 'POST /admin/coupons': (b) => (posted.push(b), coupon()) });
    await user.type(screen.getByLabelText(/نام کمپین/), 'تست');
    await user.type(screen.getByLabelText(/^کد/), 'TEST-1');
    await user.type(screen.getByLabelText(/مقدار/), '101');
    await user.click(screen.getByRole('button', { name: 'فعال‌سازی' }));
    expect(await screen.findByText('درصد تخفیف نمی‌تواند بیشتر از ۱۰۰ باشد.')).toBeInTheDocument();
    expect(posted).toEqual([]);
  });

  it('rejects an expiry before the start', async () => {
    const posted: unknown[] = [];
    const user = await open({ 'POST /admin/coupons': (b) => (posted.push(b), coupon()) });
    await user.type(screen.getByLabelText(/نام کمپین/), 'تست');
    await user.type(screen.getByLabelText(/^کد/), 'TEST-1');
    await user.type(screen.getByLabelText(/مقدار/), '10');
    fireEvent.change(screen.getByLabelText(/انقضا/), { target: { value: '2000-01-01T00:00' } });
    await user.click(screen.getByRole('button', { name: 'فعال‌سازی' }));
    expect(await screen.findByText('تاریخ انقضا باید بعد از تاریخ شروع باشد.')).toBeInTheDocument();
    expect(posted).toEqual([]);
  });

  it('«ساخت خودکار» fills the code; a valid form posts the normalized body', async () => {
    const posted: Record<string, unknown>[] = [];
    const user = await open({
      'GET /admin/coupons/generate-code': () => ({ code: 'K7M2-QX9P' }),
      'POST /admin/coupons': (b) => (posted.push(b as Record<string, unknown>), coupon()),
    });
    await user.click(screen.getByRole('button', { name: 'ساخت خودکار' }));
    await waitFor(() => expect(screen.getByLabelText(/^کد/)).toHaveValue('K7M2-QX9P'));
    await user.type(screen.getByLabelText(/نام کمپین/), 'جشنواره');
    await user.type(screen.getByLabelText(/مقدار/), '۲۰');
    await user.type(screen.getByLabelText(/سقف کل استفاده/), '500');
    await user.click(screen.getByRole('button', { name: 'فعال‌سازی' }));
    await waitFor(() => expect(posted).toHaveLength(1));
    expect(posted[0]).toMatchObject({
      campaignName: 'جشنواره', code: 'K7M2-QX9P', discountType: 'percentage', discountValue: 20, totalUsageLimit: 500, perCustomerLimit: 1,
      applicableServices: ['space_booking'], allowStacking: false,
    });
  });
});

describe('bulk dialog', () => {
  it('generates codes and «کپی همه» copies them one per line', async () => {
    let body: Record<string, unknown> | undefined;
    mockFetch({
      ...base,
      'GET /admin/coupons': () => page([]),
      'POST /admin/coupons/bulk': (b) => ((body = b as Record<string, unknown>), { batchId: 'b', count: 3, codes: ['PRE-AAAA-BBBB', 'PRE-CCCC-DDDD', 'PRE-EEEE-FFFF'] }),
    });
    const user = userEvent.setup();
    renderPage(<AdminCouponsPage />, { path: '/admin/coupons' });
    await user.click(await screen.findByRole('button', { name: 'ساخت انبوه' }));
    await user.type(screen.getByLabelText(/نام کمپین/), 'انبوه');
    await user.type(screen.getByLabelText(/تعداد/), '3');
    await user.type(screen.getByLabelText(/پیشوند/), 'pre');
    await user.type(screen.getByLabelText(/مقدار/), '10');
    await user.click(screen.getByRole('button', { name: 'ساخت کدها' }));
    expect(await screen.findByText('PRE-CCCC-DDDD')).toBeInTheDocument();
    expect(body).toMatchObject({ count: 3, prefix: 'pre', discountValue: 10, campaignName: 'انبوه' });
    await user.click(screen.getByRole('button', { name: 'کپی همه' }));
    expect(await navigator.clipboard.readText()).toBe('PRE-AAAA-BBBB\nPRE-CCCC-DDDD\nPRE-EEEE-FFFF');
  });

  it('refuses a count above 500', async () => {
    mockFetch({ ...base, 'GET /admin/coupons': () => page([]) });
    const user = userEvent.setup();
    renderPage(<AdminCouponsPage />, { path: '/admin/coupons' });
    await user.click(await screen.findByRole('button', { name: 'ساخت انبوه' }));
    await user.type(screen.getByLabelText(/نام کمپین/), 'انبوه');
    await user.type(screen.getByLabelText(/تعداد/), '501');
    await user.type(screen.getByLabelText(/مقدار/), '10');
    await user.click(screen.getByRole('button', { name: 'ساخت کدها' }));
    expect(await screen.findByText('حداکثر ۵۰۰ کد در هر بار قابل ساخت است.')).toBeInTheDocument();
  });
});
