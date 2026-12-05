import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { PlatformSettings } from '@/features/admin/platform-api';
import { calls, json, mockApi, renderRoutes } from '../test-utils';
import SettingsPage from './SettingsPage';

afterEach(() => vi.unstubAllGlobals());

const settings: PlatformSettings = {
  revenue: { competitionCoachPercent: null, challengeCoachPercent: 0, platformCourseCoachPercent: 5, coachCourseCoachPercent: 85, tuitionCoachPercent: 100, clubJudgesPercent: 30 },
  platformFeePercent: 0,
  withdrawalMin: 50_000,
  tuitionDueDay: 5,
  supportPhone: '',
  sellerCommissionPercent: 10,
  coachShare: { shop_order: { enabled: false, mode: 'percent', value: 10 }, club_fee: { enabled: false, mode: 'percent', value: 10 } },
  registrationOpen: { coach: true, student: true, parent: true, club_manager: true, legal_entity: true, seller: true },
};

const api = () =>
  mockApi((u, i) => {
    if (u.pathname !== '/api/v1/admin/settings') return undefined;
    if (i.method === 'PATCH') return json(200, { ...settings, ...JSON.parse(String(i.body)), updatedAt: '2026-11-16T08:00:00.000Z' });
    return json(200, settings);
  });

const render = () => renderRoutes([{ path: '/admin/settings', element: <SettingsPage /> }], '/admin/settings');

describe('/admin/settings', () => {
  it('accepts Persian digits and saves the form', async () => {
    const fn = api();
    render();
    expect(await screen.findByRole('heading', { level: 1, name: 'تنظیمات' })).toBeInTheDocument();
    const fee = await screen.findByLabelText('کارمزد پلتفرم (درصد)');
    await userEvent.clear(fee);
    await userEvent.type(fee, '۷٫۵');
    const min = screen.getByLabelText('حداقل مبلغ برداشت');
    await userEvent.clear(min);
    await userEvent.type(min, '۱۰۰۰۰۰');
    const day = screen.getByLabelText('روز سررسید شهریه');
    await userEvent.clear(day);
    await userEvent.type(day, '۱۰');
    await userEvent.type(screen.getByLabelText(/شمارهٔ پشتیبانی/), '۰۲۱۸۸۸۸۷۷۷۷');
    await userEvent.click(screen.getByRole('switch', { name: 'ثبت‌نام مربی' }));
    await userEvent.click(screen.getByRole('button', { name: 'ذخیرهٔ تغییرات' }));
    await waitFor(() =>
      expect(calls(fn, 'PATCH')[0]?.body).toEqual({
        platformFeePercent: 7.5,
        withdrawalMin: 100_000,
        tuitionDueDay: 10,
        supportPhone: '02188887777',
        sellerCommissionPercent: 10,
        coachShare: settings.coachShare,
        registrationOpen: { coach: false, student: true, parent: true, club_manager: true, legal_entity: true, seller: true },
      }),
    );
    expect(await screen.findByText('تنظیمات ذخیره شد.')).toBeInTheDocument();
  });

  it('sets the sellers’ commission (whole percent, 0–50) and the seller registration toggle', async () => {
    const fn = api();
    render();
    const fee = await screen.findByLabelText('کارمزد فروش فروشندگان (درصد)');
    expect(fee).toHaveValue('۱۰');
    await userEvent.clear(fee);
    await userEvent.type(fee, '۷٫۵');
    await userEvent.click(screen.getByRole('button', { name: 'ذخیرهٔ تغییرات' }));
    expect(await screen.findByText('کارمزد فروشندگان باید عدد صحیح بین ۰ و ۵۰ باشد.')).toBeInTheDocument();
    expect(calls(fn, 'PATCH')).toHaveLength(0);
    await userEvent.clear(fee);
    await userEvent.type(fee, '۱۵');
    await userEvent.click(screen.getByRole('switch', { name: 'ثبت‌نام فروشنده' }));
    await userEvent.click(screen.getByRole('button', { name: 'ذخیرهٔ تغییرات' }));
    await waitFor(() => expect(calls(fn, 'PATCH')[0]?.body).toMatchObject({ sellerCommissionPercent: 15, registrationOpen: { seller: false } }));
  });

  it('edits the coach revenue-share rules and rejects an invalid percent', async () => {
    const fn = api();
    render();
    await screen.findByRole('heading', { name: 'سهم مربی از خرید' });
    await userEvent.click(screen.getByRole('switch', { name: 'خرید از فروشگاه' }));
    const [valueInput] = screen.getAllByLabelText('درصد سهم');
    await userEvent.clear(valueInput!);
    await userEvent.type(valueInput!, '۱۵۰');
    await userEvent.click(screen.getByRole('button', { name: 'ذخیرهٔ تغییرات' }));
    expect(await screen.findByText('سهم درصدی حداکثر ۱۰۰٪ است.')).toBeInTheDocument();
    expect(calls(fn, 'PATCH')).toHaveLength(0);
    await userEvent.clear(valueInput!);
    await userEvent.type(valueInput!, '۱۲');
    await userEvent.click(screen.getByRole('button', { name: 'ذخیرهٔ تغییرات' }));
    await waitFor(() =>
      expect(calls(fn, 'PATCH')[0]?.body).toMatchObject({
        coachShare: { shop_order: { enabled: true, mode: 'percent', value: 12 }, club_fee: { enabled: false, mode: 'percent', value: 10 } },
      }),
    );
  });

  it('explains that the tuition due day is applied (p5 integration)', async () => {
    api();
    render();
    await screen.findByLabelText('روز سررسید شهریه');
    expect(screen.getByText('روز ماه شمسی (۱ تا ۲۹)؛ شهریهٔ پرداخت‌نشده پس از این روز معوق می‌شود.')).toBeInTheDocument();
  });

  it('reads a decimal fee typed with «/» like the shared number parser', async () => {
    const fn = api();
    render();
    const fee = await screen.findByLabelText('کارمزد پلتفرم (درصد)');
    await userEvent.clear(fee);
    await userEvent.type(fee, '۲/۵');
    await userEvent.click(screen.getByRole('button', { name: 'ذخیرهٔ تغییرات' }));
    await waitFor(() => expect(calls(fn, 'PATCH')[0]?.body).toMatchObject({ platformFeePercent: 2.5 }));
  });

  it('shows validation errors and does not save', async () => {
    const fn = api();
    render();
    const fee = await screen.findByLabelText('کارمزد پلتفرم (درصد)');
    await userEvent.clear(fee);
    await userEvent.type(fee, '۶۰');
    const min = screen.getByLabelText('حداقل مبلغ برداشت');
    await userEvent.clear(min);
    await userEvent.type(min, '۱۰۰۰');
    const day = screen.getByLabelText('روز سررسید شهریه');
    await userEvent.clear(day);
    await userEvent.type(day, '۳۱');
    await userEvent.click(screen.getByRole('button', { name: 'ذخیرهٔ تغییرات' }));
    expect(await screen.findByText('کارمزد حداکثر ۵۰٪ است.')).toBeInTheDocument();
    expect(screen.getByText('حداقل برداشت نمی‌تواند کمتر از ۵۰٬۰۰۰ تومان باشد.')).toBeInTheDocument();
    expect(screen.getByText('روز سررسید بین ۱ تا ۲۹ است.')).toBeInTheDocument();
    expect(calls(fn, 'PATCH')).toHaveLength(0);
  });
});
