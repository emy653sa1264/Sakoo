import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { fakeAuth, me, mockFetch, renderPage } from '@/test/render';
import { dashboardFixture, sessionFixture, TODAY } from '@/features/coach/fixtures';
import CoachDashboardPage from './CoachDashboardPage';

afterEach(() => vi.unstubAllGlobals());

const auth = fakeAuth({ user: me({ firstName: 'علی', roles: [{ role: 'coach', status: 'approved', coachCode: '4218' }] }) });

function setup(over = {}, invites: unknown[] = []) {
  return mockFetch({
    'GET /coach/dashboard': () => dashboardFixture(over),
    'GET /coach/club-invites': () => invites,
    'GET /notifications/unread-count': () => ({ count: 2 }),
    'POST /coach/classes/c1/sessions': () => sessionFixture(),
  });
}

describe('CoachDashboardPage (board 04)', () => {
  it('greets the coach and shows the next class, KPIs and honest estimates', async () => {
    setup();
    renderPage(<CoachDashboardPage />, { path: '/coach', auth });
    expect(await screen.findByRole('heading', { level: 1, name: 'سلام علی، روز خوبی داشته باشید' })).toBeInTheDocument();
    const next = screen.getByRole('region', { name: /کلاس بعدی/ });
    expect(within(next).getByText('تکواندو نونهالان · گروه آ')).toBeInTheDocument();
    expect(within(next).getByText('۴۰ دقیقهٔ دیگر', { exact: false })).toBeInTheDocument();

    const kpis = screen.getByRole('region', { name: 'شاخص‌های کلیدی' });
    expect(within(kpis).getByText('۸۶')).toBeInTheDocument();
    expect(within(kpis).getByText('۹۲٪')).toBeInTheDocument();
    expect(within(kpis).getByText('۴۸٫۶')).toBeInTheDocument();
    expect(within(kpis).getAllByText('تخمینی').length).toBeGreaterThan(0);

    expect(screen.getByRole('region', { name: 'نرخ حضور هفتگی' })).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'روند درآمد ماهانه' })).toBeInTheDocument();
    expect(screen.getByText('سارا محمدی')).toBeInTheDocument();
    expect(screen.getByText('۳ غیبت پشت سر هم')).toBeInTheDocument();
    expect(screen.getByText('۳ درخواست عضویت')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /برنامهٔ هفتگی ووشو/ })).toHaveAttribute('href', '/coach/programs/p1');
  });

  it('shows real overdue tuition from the tuition API', async () => {
    const base = dashboardFixture();
    setup({ stats: { ...base.stats, overdueTuition: { estimated: false, students: 3, toman: 1_350_000 } } });
    renderPage(<CoachDashboardPage />, { path: '/coach', auth });
    const kpis = await screen.findByRole('region', { name: 'شاخص‌های کلیدی' });
    const card = within(kpis).getByText('شهریهٔ معوق').closest('div')!.parentElement!;
    // Board 04: the big number is the students who owe, then «شاگرد · N میلیون», then the red board-04 «ارسال یادآور پرداخت» action.
    expect(within(card).getByText('۳')).toBeInTheDocument();
    expect(within(card).getByText('شاگرد · ۱٫۴ میلیون')).toBeInTheDocument();
    expect(within(card).getByRole('button', { name: 'ارسال یادآور پرداخت' })).toBeInTheDocument();
  });

  it('the hero CTA is the white board-04 button', async () => {
    setup();
    renderPage(<CoachDashboardPage />, { path: '/coach', auth });
    const cta = await screen.findByRole('button', { name: 'ثبت حضور و غیاب' });
    expect(cta).toHaveClass('bg-white', 'text-navy');
    expect(screen.getByRole('link', { name: 'برنامهٔ جلسه' })).toHaveClass('bg-transparent');
  });

  it('sends a payment reminder to every overdue fee from the overdue tuition card', async () => {
    const base = dashboardFixture();
    const fetch = setup({ stats: { ...base.stats, overdueTuition: { estimated: false, students: 3, toman: 1_350_000 } } });
    fetch.mockClear();
    const routes = fetch.getMockImplementation()!;
    fetch.mockImplementation(async (input, init) =>
      String(input).includes('/coach/finance/reminders')
        ? new Response(JSON.stringify({ sent: 2, skipped: 1 }), { status: 201, headers: { 'Content-Type': 'application/json' } })
        : routes(input, init),
    );
    renderPage(<CoachDashboardPage />, { path: '/coach', auth });
    const kpis = await screen.findByRole('region', { name: 'شاخص‌های کلیدی' });
    await userEvent.click(within(kpis).getByRole('button', { name: 'ارسال یادآور پرداخت' }));
    await waitFor(() => {
      const call = fetch.mock.calls.find(([u]) => String(u).includes('/coach/finance/reminders'));
      expect(call![1]!.method).toBe('POST');
      expect(JSON.parse(String(call![1]!.body))).toEqual({ all: true });
    });
    expect(await within(kpis).findByText('یادآور برای ۲ مورد ارسال شد')).toBeInTheDocument();
  });

  it('has no reminder button when nobody owes tuition', async () => {
    const base = dashboardFixture();
    setup({ stats: { ...base.stats, overdueTuition: { estimated: false, students: 0, toman: 0 } } });
    renderPage(<CoachDashboardPage />, { path: '/coach', auth });
    const kpis = await screen.findByRole('region', { name: 'شاخص‌های کلیدی' });
    expect(within(kpis).queryByRole('button', { name: 'ارسال یادآور پرداخت' })).not.toBeInTheDocument();
  });

  it('labels revenue as received tuition once it is no longer an estimate', async () => {
    const base = dashboardFixture();
    setup({ stats: { ...base.stats, revenue: { estimated: false, toman: 2_000_000, deltaPercent: null } } });
    renderPage(<CoachDashboardPage />, { path: '/coach', auth });
    expect(await screen.findByText('میلیون تومان · شهریه‌های دریافتی')).toBeInTheDocument();
  });

  it('opens today’s session and goes to attendance taking', async () => {
    const fetch = setup();
    renderPage(<CoachDashboardPage />, { path: '/coach', auth });
    const next = await screen.findByRole('region', { name: /کلاس بعدی/ });
    await userEvent.click(within(next).getByRole('button', { name: 'ثبت حضور و غیاب' }));
    await waitFor(() => expect(screen.getByTestId('where')).toHaveTextContent('/coach/attendance/s1'));
    const call = fetch.mock.calls.find(([u]) => String(u).includes('/coach/classes/c1/sessions'));
    expect(JSON.parse(String(call![1]!.body))).toEqual({ date: TODAY });
  });

  it('shows pending club invitations', async () => {
    setup({}, [{ clubId: 'k1', name: 'باشگاه آرین', disciplines: [] }]);
    renderPage(<CoachDashboardPage />, { path: '/coach', auth });
    expect(await screen.findByRole('link', { name: /دعوت باشگاه آرین/ })).toHaveAttribute('href', '/coach/invites');
  });

  it('links to unread parent messages', async () => {
    mockFetch({
      'GET /coach/dashboard': () => dashboardFixture(),
      'GET /coach/club-invites': () => [],
      'GET /messages/unread-count': () => ({ count: 3 }),
    });
    renderPage(<CoachDashboardPage />, { path: '/coach', auth });
    expect(await screen.findByRole('link', { name: /۳ پیام خوانده‌نشده از والدین/ })).toHaveAttribute('href', '/coach/messages');
  });

  it('shows an empty next-class state for a coach with no classes', async () => {
    setup({ nextSession: null, today: [], todayClassCount: 0 });
    renderPage(<CoachDashboardPage />, { path: '/coach', auth });
    expect(await screen.findByText('کلاسی در هفتهٔ پیش رو ندارید')).toBeInTheDocument();
    expect(screen.getAllByRole('link', { name: /کلاس جدید/ })[0]).toHaveAttribute('href', '/coach/classes/new');
  });
});
