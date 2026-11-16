import { screen, within } from '@testing-library/react';
import { fakeAuth, me, mockFetch, renderPage } from '@/test/render';
import type { ApplicationDto } from '@/lib/queries';
import { RegistrationStatusPage } from './RegistrationStatusPage';

afterEach(() => vi.unstubAllGlobals());

const app = (over: Partial<ApplicationDto>): ApplicationDto => ({
  id: 'a1',
  role: 'coach',
  status: 'pending',
  trackingCode: '84217',
  data: {},
  items: [{ key: 'personal', status: 'pending' }],
  history: [{ status: 'pending', at: '2026-11-16T06:42:00.000Z' }],
  submittedAt: '2026-11-16T06:42:00.000Z',
  ...over,
});

const render = (apps: ApplicationDto[]) => {
  mockFetch({ 'GET /registrations/mine': () => apps });
  return renderPage(<RegistrationStatusPage />, { path: '/register/status', auth: fakeAuth({ user: me({ roles: [{ role: 'coach', status: 'pending' }] }) }) });
};

describe('RegistrationStatusPage', () => {
  it('shows a pending application with tracking code and timeline', async () => {
    render([app({})]);
    const card = await screen.findByRole('article', { name: 'درخواست شما ارسال شد' });
    expect(within(card).getByText('در انتظار بررسی')).toBeInTheDocument();
    expect(within(card).getByText(/کد پیگیری ۸۴۲۱۷/)).toBeInTheDocument();
    const steps = within(card).getAllByRole('listitem');
    expect(steps.map((s) => s.getAttribute('data-state'))).toEqual(['done', 'current', 'upcoming']);
    expect(steps[0]).toHaveTextContent('۲۵ آبان');
  });

  it('offers the correction flow with the admin message', async () => {
    render([app({ status: 'correction_required', adminMessage: 'تصویر گواهی خوانا نیست.' })]);
    const card = await screen.findByRole('article', { name: 'درخواست شما نیاز به اصلاح دارد' });
    expect(within(card).getByText('تصویر گواهی خوانا نیست.')).toBeInTheDocument();
    expect(within(card).getByRole('link', { name: 'اصلاح درخواست' })).toHaveAttribute('href', '/register/fix/a1');
  });

  it('links an approved role to its panel and a rejected one to a new application', async () => {
    render([
      app({ id: 'a1', status: 'approved', decidedAt: '2026-11-17T08:00:00.000Z' }),
      app({ id: 'a2', role: 'parent', status: 'rejected', adminMessage: 'مدارک ناقص بود.' }),
    ]);
    expect(await screen.findByRole('link', { name: 'ورود به پنل مربی' })).toHaveAttribute('href', '/coach');
    expect(screen.getByText('مدارک ناقص بود.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'ثبت درخواست جدید' })).toHaveAttribute('href', '/register?role=parent');
  });

  it('shows an empty state without applications', async () => {
    render([]);
    expect(await screen.findByText('هنوز درخواستی ثبت نکرده‌اید')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'شروع ثبت‌نام' })).toHaveAttribute('href', '/register');
  });
});
