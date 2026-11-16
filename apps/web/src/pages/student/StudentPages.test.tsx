import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { attendance, badges, coachInfo, program, skills } from '@/features/family/fixtures';
import { apiError, fakeAuth, me, mockFetch, renderPage } from '@/test/render';
import StudentAttendancePage from './StudentAttendancePage';
import StudentBadgesPage from './StudentBadgesPage';
import StudentLinkParentPage from './StudentLinkParentPage';
import StudentProfilePage from './StudentProfilePage';
import StudentProgressPage from './StudentProgressPage';
import StudentTrainingPage from './StudentTrainingPage';

afterEach(() => vi.unstubAllGlobals());

describe('StudentProgressPage', () => {
  it('charts the selected skill and lists coach notes; switching skills updates both', async () => {
    mockFetch({ 'GET /student/progress': () => skills });
    renderPage(<StudentProgressPage />, { path: '/student/progress' });
    const tab = await screen.findByRole('tab', { name: 'اسپلیت ۱۸۰ درجه' });
    expect(tab).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByRole('img', { name: /اسپلیت ۱۸۰ درجه: ۹۶٪، ۳ ثبت/ })).toBeInTheDocument();
    expect(screen.getByText(/فقط ۴٪ مانده!/)).toBeInTheDocument();
    expect(screen.getByText('+۱۸٪ در ۳ جلسه')).toBeInTheDocument();

    await userEvent.click(screen.getByRole('tab', { name: 'پومسه ۴' }));
    expect(screen.getByRole('img', { name: /پومسه ۴: ۱۰۰٪/ })).toBeInTheDocument();
    expect(screen.queryByText(/فقط ۴٪ مانده!/)).not.toBeInTheDocument();
  });

  it('explains an empty history', async () => {
    mockFetch({ 'GET /student/progress': () => [] });
    renderPage(<StudentProgressPage />, { path: '/student/progress' });
    expect(await screen.findByText('مربی هنوز مهارتی ثبت نکرده است')).toBeInTheDocument();
  });
});

describe('StudentTrainingPage', () => {
  it('shows course week, progress and this week exercises', async () => {
    mockFetch({ 'GET /student/program': () => [program] });
    renderPage(<StudentTrainingPage />, { path: '/student/training' });
    const card = await screen.findByRole('region', { name: 'نونهالان · پایه' });
    expect(within(card).getByText('هفتهٔ ۵ از ۱۲')).toBeInTheDocument();
    expect(within(card).getByRole('progressbar', { name: 'پیشرفت دوره' })).toBeInTheDocument();
    expect(within(card).getByText('لانچ عمیق')).toBeInTheDocument();
  });
});

describe('StudentBadgesPage', () => {
  it('separates skill badges from official certificates', async () => {
    mockFetch({ 'GET /student/badges': () => badges });
    renderPage(<StudentBadgesPage />, { path: '/student/badges' });
    expect(await screen.findByRole('tab', { name: 'نشان‌های مهارت · ۲' })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByText('تازه: پومسه ۴')).toBeInTheDocument();
    expect(screen.getByText('۹۶٪')).toBeInTheDocument(); // locked next goal
    await userEvent.click(screen.getByRole('tab', { name: 'گواهی رسمی · ۰' }));
    expect(screen.getByText('هنوز گواهی رسمی ندارید')).toBeInTheDocument();
    expect(screen.queryByText('تازه: پومسه ۴')).not.toBeInTheDocument();
  });
});

describe('StudentAttendancePage', () => {
  it('shows the rate, counts and each session status', async () => {
    mockFetch({ 'GET /student/attendance': () => attendance });
    renderPage(<StudentAttendancePage />, { path: '/student/attendance' });
    expect(await screen.findByText('۹۲٫۳٪')).toBeInTheDocument();
    const list = screen.getByRole('region', { name: 'جلسه‌های اخیر' });
    expect(within(list).getAllByRole('listitem')).toHaveLength(3);
    expect(within(list).getByText('تأخیر')).toBeInTheDocument();
    expect(within(list).getByText('غایب')).toBeInTheDocument();
  });
});

describe('StudentLinkParentPage', () => {
  it('generates a code with its expiry and can regenerate it', async () => {
    let n = 0;
    const fetch = mockFetch({
      'POST /student/parent-link-code': () => ({ code: n++ ? '000777' : '482915', expiresAt: '2026-11-23T10:00:00.000Z' }),
    });
    renderPage(<StudentLinkParentPage />, { path: '/student/link-parent' });
    await userEvent.click(screen.getByRole('button', { name: 'ساخت کد ۶ رقمی' }));
    expect(await screen.findByLabelText('کد اتصال: ۴۸۲۹۱۵')).toBeInTheDocument();
    expect(screen.getByText(/معتبر تا ۲ آذر ۱۴۰۵ · ساعت ۱۳:۳۰/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'ساخت کد جدید' }));
    expect(await screen.findByLabelText('کد اتصال: ۰۰۰۷۷۷')).toBeInTheDocument();
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it('shows the server error', async () => {
    mockFetch({ 'POST /student/parent-link-code': () => apiError(500, 'INTERNAL_ERROR', 'ساخت کد ممکن نشد. دوباره تلاش کنید.') });
    renderPage(<StudentLinkParentPage />, { path: '/student/link-parent' });
    await userEvent.click(screen.getByRole('button', { name: 'ساخت کد ۶ رقمی' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('ساخت کد ممکن نشد');
  });
});

describe('StudentProfilePage', () => {
  it('shows the account, coaches and the link-parent shortcut', async () => {
    mockFetch({ 'GET /student/coaches': () => [coachInfo, { id: 'c2', name: 'مریم کاظمی', coachCode: '5218', disciplines: [] }] });
    const auth = fakeAuth({ user: me({ firstName: 'سارا', lastName: 'محمدی', roles: [{ role: 'student', status: 'approved' }] }) });
    renderPage(<StudentProfilePage />, { path: '/student/profile', auth });
    expect(screen.getByRole('heading', { level: 1, name: 'سارا محمدی' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /اتصال حساب والدین/ })).toHaveAttribute('href', '/student/link-parent');
    expect(await screen.findByText('علی رضایی')).toBeInTheDocument();
    expect(screen.getByText('مریم کاظمی')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /مربیان من/ })).toHaveAttribute('href', '/student/coaches');
  });
});
