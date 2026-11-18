import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { mockFetch, renderPage } from '@/test/render';
import CheckoutPage from './CheckoutPage';

vi.mock('@/features/commerce/redirect', () => ({ goToGateway: vi.fn() }));
afterEach(() => vi.unstubAllGlobals());

const space = {
  id: 's1', name: 'سالن تاتامی A', clubName: 'باشگاه آریا', sportId: 'taekwondo', cityId: 'fars-shiraz', pricingType: 'hourly', basePrice: 300000, capacity: 15,
  ownerKind: 'club', ownerName: 'رضا آرین', status: 'published', address: 'شیراز', provinceId: 'fars', imageUrls: [], equipment: [], schedule: [],
  createdAt: '2026-11-01T00:00:00.000Z', updatedAt: '2026-11-01T00:00:00.000Z',
};
const plain = { originalPrice: 300000, clubDiscount: 0, couponDiscount: 0, totalDiscount: 0, finalPayable: 300000 };
const withCoupon = { originalPrice: 300000, clubDiscount: 0, couponDiscount: 30000, totalDiscount: 30000, finalPayable: 270000, couponApplied: true };
const okCheck = { ok: true, couponId: 'c1', discountType: 'percentage', discountValue: 10, maximumDiscountAmount: null };
const hasCode = (b: unknown) => !!(b as { couponCode?: string }).couponCode;

describe('CheckoutPage coupon box', () => {
  const open = () => renderPage(<CheckoutPage />, { path: '/spaces/s1/book?date=2026-12-05&start=16:00&units=1', pattern: '/spaces/:id/book' });
  const base = {
    'GET /spaces/s1': () => space,
    'GET /spaces/s1/availability': () => [{ date: '2026-12-05', slots: [{ start: '16:00', end: '17:00', price: 300000, state: 'free' }] }],
    'GET /wallet': () => ({ balance: 800000, currency: 'IRT' }),
  };

  it('applies a valid code: checks it, re-quotes with it and books with it', async () => {
    const created: unknown[] = [];
    const checks: unknown[] = [];
    mockFetch({
      ...base,
      'POST /coupons/check': (b) => (checks.push(b), okCheck),
      'POST /bookings/quote': (b) => (hasCode(b) ? { breakdown: withCoupon, couponId: 'c1' } : { breakdown: plain }),
      'POST /bookings': (b) => (created.push(b), { id: 'b1' }),
    });
    const user = userEvent.setup();
    open();
    expect(await screen.findByRole('button', { name: /پرداخت ۳۰۰٬۰۰۰ تومان/ })).toBeEnabled();
    await user.type(screen.getByLabelText('کد تخفیف'), 'save-10');
    await user.click(screen.getByRole('button', { name: 'اعمال' }));
    expect(await screen.findByText('کد تخفیف اعمال شد.')).toBeInTheDocument();
    expect(checks).toEqual([{ code: 'save-10', spaceId: 's1', originalPrice: 300000 }]);
    expect(await screen.findByRole('button', { name: /پرداخت ۲۷۰٬۰۰۰ تومان/ })).toBeEnabled();
    expect(screen.getByText('−۳۰٬۰۰۰ تومان')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /پرداخت ۲۷۰٬۰۰۰ تومان/ }));
    await waitFor(() => expect(created).toHaveLength(1));
    expect(created[0]).toMatchObject({ spaceId: 's1', payWith: 'wallet', couponCode: 'save-10' });
  });

  it('shows the Persian reason of a rejected code and keeps the plain price', async () => {
    mockFetch({
      ...base,
      'POST /coupons/check': () => ({ ok: false, reason: 'expired', message: 'مهلت استفاده از این کد تخفیف به پایان رسیده است.' }),
      'POST /bookings/quote': () => ({ breakdown: plain }),
    });
    const user = userEvent.setup();
    open();
    await screen.findByRole('button', { name: /پرداخت ۳۰۰٬۰۰۰ تومان/ });
    await user.type(screen.getByLabelText('کد تخفیف'), 'OLD-1');
    await user.click(screen.getByRole('button', { name: 'اعمال' }));
    expect(await screen.findByText('مهلت استفاده از این کد تخفیف به پایان رسیده است.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /پرداخت ۳۰۰٬۰۰۰ تومان/ })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'حذف کد' })).not.toBeInTheDocument();
  });

  it('shows the stacking note when the better club offer won', async () => {
    const offerOnly = { originalPrice: 300000, clubDiscount: 90000, couponDiscount: 0, totalDiscount: 90000, finalPayable: 210000 };
    mockFetch({
      ...base,
      'POST /coupons/check': () => okCheck,
      'POST /bookings/quote': (b) =>
        hasCode(b)
          ? { breakdown: { ...offerOnly, couponApplied: false, couponSkippedReason: 'stacking_disabled' }, offerId: 'o1' }
          : { breakdown: offerOnly, offerId: 'o1' },
    });
    const user = userEvent.setup();
    open();
    await screen.findByRole('button', { name: /پرداخت ۲۱۰٬۰۰۰ تومان/ });
    await user.type(screen.getByLabelText('کد تخفیف'), 'SAVE-10');
    await user.click(screen.getByRole('button', { name: 'اعمال' }));
    expect(await screen.findByText('با تخفیف باشگاه قابل ترکیب نیست؛ تخفیف بهتر اعمال شد')).toBeInTheDocument();
  });

  it('removing the code returns to the plain price', async () => {
    mockFetch({
      ...base,
      'POST /coupons/check': () => okCheck,
      'POST /bookings/quote': (b) => (hasCode(b) ? { breakdown: withCoupon, couponId: 'c1' } : { breakdown: plain }),
    });
    const user = userEvent.setup();
    open();
    await screen.findByRole('button', { name: /پرداخت ۳۰۰٬۰۰۰ تومان/ });
    await user.type(screen.getByLabelText('کد تخفیف'), 'SAVE-10');
    await user.click(screen.getByRole('button', { name: 'اعمال' }));
    await user.click(await screen.findByRole('button', { name: 'حذف کد' }));
    expect(await screen.findByRole('button', { name: /پرداخت ۳۰۰٬۰۰۰ تومان/ })).toBeInTheDocument();
    expect(screen.queryByText('کد تخفیف اعمال شد.')).not.toBeInTheDocument();
  });

  it('a booking that fails on the coupon shows the server message', async () => {
    mockFetch({
      ...base,
      'POST /coupons/check': () => okCheck,
      'POST /bookings/quote': (b) => (hasCode(b) ? { breakdown: withCoupon, couponId: 'c1' } : { breakdown: plain }),
      'POST /bookings': () => new Response(JSON.stringify({ statusCode: 409, code: 'COUPON_EXHAUSTED', message: 'ظرفیت استفاده از این کد تخفیف تکمیل شده است.' }), { status: 409 }),
    });
    const user = userEvent.setup();
    open();
    await screen.findByRole('button', { name: /پرداخت ۳۰۰٬۰۰۰ تومان/ });
    await user.type(screen.getByLabelText('کد تخفیف'), 'SAVE-10');
    await user.click(screen.getByRole('button', { name: 'اعمال' }));
    await user.click(await screen.findByRole('button', { name: /پرداخت ۲۷۰٬۰۰۰ تومان/ }));
    expect(await screen.findByText(/ظرفیت استفاده از این کد تخفیف تکمیل شده است/)).toBeInTheDocument();
  });
});
