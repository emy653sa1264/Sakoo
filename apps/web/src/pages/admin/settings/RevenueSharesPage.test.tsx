import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { RevenueBeneficiary } from '@/features/admin/platform-api';
import { calls, json, mockApi, renderRoutes } from '../test-utils';
import RevenueSharesPage from './RevenueSharesPage';

afterEach(() => vi.unstubAllGlobals());

const owner: RevenueBeneficiary = {
  id: 'b1',
  name: 'مالک سکو',
  kind: 'business_owner',
  active: true,
  rules: { shop_order: { enabled: true, mode: 'percent', value: 5 } },
  userId: 'u1',
  user: { mobile: '09121700001', name: 'مهدی کریمی' },
  balance: 120_000,
};

function api(items: RevenueBeneficiary[] = [owner]) {
  let list = items;
  return mockApi((u, i) => {
    if (!u.pathname.startsWith('/api/v1/admin/revenue-shares')) return undefined;
    const id = u.pathname.split('/')[5];
    if (i.method === 'POST') {
      const b = JSON.parse(String(i.body));
      list = [...list, { ...owner, id: 'b2', name: b.name, kind: b.kind, rules: b.rules }];
      return json(201, list[list.length - 1]);
    }
    if (i.method === 'PATCH') {
      const b = JSON.parse(String(i.body));
      list = list.map((x) => (x.id === id ? { ...x, ...b } : x));
      return json(200, list.find((x) => x.id === id));
    }
    if (i.method === 'DELETE') {
      list = list.filter((x) => x.id !== id);
      return json(200, { ok: true });
    }
    return json(200, { items: list });
  });
}

const render = () => renderRoutes([{ path: '/admin/revenue-shares', element: <RevenueSharesPage /> }], '/admin/revenue-shares');

describe('/admin/revenue-shares', () => {
  it('lists beneficiaries with their wallet owner, balance and rules', async () => {
    api();
    render();
    expect(await screen.findByText(/مالک سکو/)).toBeInTheDocument();
    expect(screen.getByText(/مهدی کریمی/)).toBeInTheDocument();
    expect(screen.getByText(/خرید از فروشگاه: ۵٪/)).toBeInTheDocument();
    expect(screen.getByText(/هزینه عضویت باشگاه: بدون سهم/)).toBeInTheDocument();
  });

  it('adds a beneficiary with a percent and a fixed rule (Persian digits accepted)', async () => {
    const fn = api([]);
    render();
    await userEvent.click(await screen.findByRole('button', { name: 'ذی‌نفع جدید' }));
    await userEvent.type(screen.getByLabelText(/نام یا عنوان/), 'بنیاد حمایت');
    await userEvent.selectOptions(screen.getByLabelText('نوع ذی‌نفع'), 'other');
    await userEvent.type(screen.getByLabelText(/موبایل صاحب کیف پول/), '۰۹۱۲۱۷۰۰۰۰۲');
    await userEvent.click(screen.getByRole('switch', { name: 'سهم برای خرید از فروشگاه فعال باشد' }));
    await userEvent.type(screen.getByLabelText('درصد سهم (خرید از فروشگاه)'), '۱۲');
    await userEvent.click(screen.getByRole('switch', { name: 'سهم برای هزینه عضویت باشگاه فعال باشد' }));
    await userEvent.selectOptions(screen.getByLabelText('نوع سهم (هزینه عضویت باشگاه)'), 'fixed');
    await userEvent.type(screen.getByLabelText('مبلغ سهم (هزینه عضویت باشگاه)'), '۲۰۰۰۰');
    await userEvent.click(screen.getByRole('button', { name: 'افزودن ذی‌نفع' }));
    await waitFor(() =>
      expect(calls(fn, 'POST')[0]?.body).toEqual({
        name: 'بنیاد حمایت',
        kind: 'other',
        mobile: '09121700002',
        active: true,
        rules: { shop_order: { enabled: true, mode: 'percent', value: 12 }, club_fee: { enabled: true, mode: 'fixed', value: 20_000 } },
      }),
    );
    expect(await screen.findByText(/بنیاد حمایت/)).toBeInTheDocument();
  });

  it('refuses a bad mobile and a percent above 100 before calling the API', async () => {
    const fn = api([]);
    render();
    await userEvent.click(await screen.findByRole('button', { name: 'ذی‌نفع جدید' }));
    await userEvent.type(screen.getByLabelText(/نام یا عنوان/), 'مالک');
    await userEvent.type(screen.getByLabelText(/موبایل صاحب کیف پول/), '123');
    await userEvent.click(screen.getByRole('button', { name: 'افزودن ذی‌نفع' }));
    expect(await screen.findByText('شمارهٔ موبایل صاحب کیف پول معتبر نیست.')).toBeInTheDocument();
    await userEvent.clear(screen.getByLabelText(/موبایل صاحب کیف پول/));
    await userEvent.type(screen.getByLabelText(/موبایل صاحب کیف پول/), '09121700002');
    await userEvent.click(screen.getByRole('switch', { name: 'سهم برای خرید از فروشگاه فعال باشد' }));
    await userEvent.type(screen.getByLabelText('درصد سهم (خرید از فروشگاه)'), '150');
    await userEvent.click(screen.getByRole('button', { name: 'افزودن ذی‌نفع' }));
    expect(await screen.findByText('سهم درصدی «خرید از فروشگاه» حداکثر ۱۰۰٪ است.')).toBeInTheDocument();
    expect(calls(fn, 'POST')).toHaveLength(0);
  });

  it('edits (disable + change the rule) and deletes after confirming', async () => {
    const fn = api();
    render();
    await userEvent.click(await screen.findByRole('button', { name: 'ویرایش مالک سکو' }));
    const form = screen.getByRole('form', { name: 'ویرایش ذی‌نفع' });
    await userEvent.click(within(form).getByRole('switch', { name: 'فعال' }));
    const pct = within(form).getByLabelText('درصد سهم (خرید از فروشگاه)');
    await userEvent.clear(pct);
    await userEvent.type(pct, '۸');
    await userEvent.click(within(form).getByRole('button', { name: 'ذخیرهٔ تغییرات' }));
    await waitFor(() =>
      expect(calls(fn, 'PATCH')[0]?.body).toMatchObject({ active: false, mobile: '09121700001', rules: { shop_order: { enabled: true, mode: 'percent', value: 8 } } }),
    );
    expect(await screen.findByText('غیرفعال')).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'حذف مالک سکو' }));
    await userEvent.click(await screen.findByRole('button', { name: 'حذف ذی‌نفع' }));
    await waitFor(() => expect(calls(fn, 'DELETE')).toHaveLength(1));
    expect(await screen.findByText('هنوز ذی‌نفعی تعریف نشده')).toBeInTheDocument();
  });
});
