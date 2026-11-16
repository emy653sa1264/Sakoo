import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { attendance, badges, childDashboard, children, skills } from '@/features/family/fixtures';
import { apiError, mockFetch, renderPage } from '@/test/render';
import ParentAttendancePage from './ParentAttendancePage';
import ParentHomePage from './ParentHomePage';
import ParentLinkChildPage from './ParentLinkChildPage';
import ParentProgressPage from './ParentProgressPage';

afterEach(() => vi.unstubAllGlobals());

const childRoutes = () => ({
  'GET /parent/children': () => children,
  'GET /parent/children/s1/dashboard': () => childDashboard('s1'),
  'GET /parent/children/s2/dashboard': () => childDashboard('s2', { today: null, week: { attended: 1, total: 2, progressDelta: 0, newBadges: 0 } }),
  'GET /parent/children/s1/progress': () => skills,
  'GET /parent/children/s2/progress': () => [],
  'GET /parent/children/s1/badges': () => badges,
  'GET /parent/children/s2/badges': () => ({ earned: [], locked: [], certificates: [] }),
  'GET /parent/children/s1/program': () => [],
  'GET /parent/children/s2/program': () => [],
  'GET /parent/children/s1/attendance': () => attendance,
  'GET /parent/children/s2/attendance': () => ({ summary: { present: 0, late: 0, absent: 0, rate: null }, recent: [] }),
});

describe('ParentHomePage', () => {
  it('shows the first child at a glance and switches children', async () => {
    mockFetch(childRoutes());
    renderPage(<ParentHomePage />, { path: '/parent' });

    const today = await screen.findByRole('region', { name: 'امروز' });
    expect(within(today).getByText('سارا امروز سر کلاس حاضر بود')).toBeInTheDocument();
    const week = screen.getByRole('region', { name: 'این هفته در یک نگاه' });
    expect(within(week).getByText('۳ از ۳')).toBeInTheDocument();
    expect(within(week).getByText('+۱۲٪')).toBeInTheDocument();
    const coach = screen.getByRole('region', { name: 'مربی' });
    expect(within(coach).getByText('علی رضایی')).toBeInTheDocument();
    expect(within(coach).getByRole('link', { name: /پیام/ })).toHaveAttribute('href', '/parent/messages?coach=c1');
    expect(await screen.findByRole('region', { name: 'برنامهٔ تمرینی' })).toHaveTextContent('برنامه‌ای ثبت نشده');
    expect(screen.getByRole('link', { name: /حضور و غیاب/ })).toHaveAttribute('href', '/parent/attendance?child=s1');

    await userEvent.click(screen.getByRole('tab', { name: /آرش/ }));
    expect(await screen.findByText('آرش امروز جلسه‌ای نداشت')).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: /آرش/ })).toHaveAttribute('aria-selected', 'true');
    expect(within(screen.getByRole('region', { name: 'این هفته در یک نگاه' })).getByText('۱ از ۲')).toBeInTheDocument();
  });

  it('lists every coach of a child with a message link for each', async () => {
    const coaches = [{ id: 'c1', name: 'علی رضایی' }, { id: 'c2', name: 'مریم کاظمی' }];
    mockFetch({ ...childRoutes(), 'GET /parent/children/s1/dashboard': () => childDashboard('s1', { coaches }) });
    renderPage(<ParentHomePage />, { path: '/parent' });
    const panel = await screen.findByRole('region', { name: 'مربیان' });
    expect(within(panel).getByRole('link', { name: 'پیام به علی رضایی' })).toHaveAttribute('href', '/parent/messages?coach=c1');
    expect(within(panel).getByRole('link', { name: 'پیام به مریم کاظمی' })).toHaveAttribute('href', '/parent/messages?coach=c2');
  });

  it('invites the parent to link a child when none is linked', async () => {
    mockFetch({ 'GET /parent/children': () => [] });
    renderPage(<ParentHomePage />, { path: '/parent' });
    expect(await screen.findByText('هنوز فرزندی متصل نشده')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'افزودن فرزند با کد' })).toHaveAttribute('href', '/parent/link');
  });
});

describe('ParentLinkChildPage', () => {
  it('links a child with a 6-digit code (Persian digits accepted) and opens their overview', async () => {
    const fetch = mockFetch({ 'POST /parent/children': (b) => ({ ...children[1], sent: b }) });
    renderPage(<ParentLinkChildPage />, { path: '/parent/link' });
    const submit = screen.getByRole('button', { name: 'اتصال' });
    expect(submit).toBeDisabled();
    await userEvent.type(screen.getByLabelText('کد ۶ رقمی'), '۴۸۲۹۱۵');
    await userEvent.click(submit);
    expect(await screen.findByTestId('where')).toHaveTextContent('/parent?child=s2');
    const init = fetch.mock.calls[0][1] as RequestInit;
    expect(JSON.parse(String(init.body))).toEqual({ code: '482915' });
  });

  it('shows invalid-code and rate-limit errors', async () => {
    let n = 0;
    mockFetch({
      'POST /parent/children': () =>
        n++ ? apiError(429, 'TOO_MANY_ATTEMPTS', 'تلاش‌های ناموفق زیاد بود.') : apiError(422, 'INVALID_LINK_CODE', 'کد وارد‌شده معتبر نیست یا منقضی شده است.'),
    });
    renderPage(<ParentLinkChildPage />, { path: '/parent/link' });
    await userEvent.type(screen.getByLabelText('کد ۶ رقمی'), '111111');
    await userEvent.click(screen.getByRole('button', { name: 'اتصال' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('معتبر نیست');
    await userEvent.click(screen.getByRole('button', { name: 'اتصال' }));
    expect(await screen.findByText('تلاش‌های ناموفق زیاد بود.')).toBeInTheDocument();
  });
});

describe('ParentProgressPage / ParentAttendancePage', () => {
  it('shows the selected child progress history', async () => {
    mockFetch(childRoutes());
    renderPage(<ParentProgressPage />, { path: '/parent/progress?child=s1' });
    expect(await screen.findByRole('img', { name: /اسپلیت ۱۸۰ درجه: ۹۶٪/ })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('tab', { name: /آرش/ }));
    expect(await screen.findByText('مربی هنوز برای این فرزند مهارتی ثبت نکرده است')).toBeInTheDocument();
  });

  it('shows the selected child attendance', async () => {
    mockFetch(childRoutes());
    renderPage(<ParentAttendancePage />, { path: '/parent/attendance?child=s1' });
    expect(await screen.findByText('۹۲٫۳٪')).toBeInTheDocument();
    expect(screen.getAllByText('تکواندو نونهالان آ')).toHaveLength(3);
  });
});
