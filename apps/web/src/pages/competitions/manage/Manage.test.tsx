import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { AuthContext } from '@/lib/auth';
import { NAV } from '@/lib/nav';
import { routes } from '@/routes/router';
import { fakeAuth, me, mockFetch } from '@/test/render';

afterEach(() => vi.unstubAllGlobals());

const comp = (o = {}) => ({
  id: 'c1', title: 'جام فارس', sportId: 'taekwondo', provinceId: 'p', cityId: 'c', venue: 'سالن', eventDate: '2027-01-20', eventEndDate: '2027-01-20', registrationDeadline: '2027-01-10T20:00:00.000Z',
  capacity: 16, registeredCount: 2, fee: 100000, status: 'draft', registrationOpen: false, format: 'auto', weightModel: 'fixed', organizerName: 'باشگاه الف', description: '', genders: ['male'],
  ageGroups: [{ key: 'open', name: 'آزاد', minAge: 8 }], weightClasses: [], rules: { weightModel: 'fixed', splitBySkill: false, weighInRequired: true, autoCategorize: true, autoPublishResults: true }, resultsPublished: false, createdAt: '', ...o,
});
const ref = { 'GET /reference/disciplines': () => [{ id: 'taekwondo', name: 'تکواندو' }], 'GET /reference/provinces': () => [{ id: 'pf', name: 'فارس' }], 'GET /reference/provinces/pf/cities': () => [{ id: 'cs', name: 'شیراز' }] };

function renderAt(path: string, role: 'club_manager' | 'coach' | 'super_admin') {
  const router = createMemoryRouter(routes, { initialEntries: [path] });
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <AuthContext.Provider value={fakeAuth({ user: me({ roles: [{ role, status: 'approved' }], activeRole: role }) })}>
        <RouterProvider router={router} />
      </AuthContext.Provider>
    </QueryClientProvider>,
  );
  return router;
}
const posts = (f: ReturnType<typeof mockFetch>) => f.mock.calls.filter((c) => (c[1] as RequestInit | undefined)?.method === 'POST');

describe('organizer', () => {
  it('nav has the organizer and admin entries', () => {
    expect(NAV.club_manager.some((i) => i.to === '/club/competitions')).toBe(true);
    expect(NAV.coach.some((i) => i.to === '/coach/competitions')).toBe(true);
    expect(NAV.super_admin.some((i) => i.to === '/admin/competitions')).toBe(true);
  });

  it('lists my competitions', async () => {
    mockFetch({ 'GET /competitions/manage': () => ({ items: [comp()], total: 1, page: 1, pageSize: 50 }) });
    renderAt('/club/competitions', 'club_manager');
    expect(await screen.findByText('جام فارس')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /مسابقهٔ جدید/ })).toHaveAttribute('href', '/club/competitions/new');
  });

  it('create form shows shared validation and posts a valid competition', async () => {
    const fetch = mockFetch({ ...ref, 'POST /competitions/manage': () => comp(), 'GET /competitions/manage/c1': () => comp() });
    renderAt('/coach/competitions/new', 'coach');
    await userEvent.click(await screen.findByRole('button', { name: 'ساخت پیش‌نویس' }));
    expect(await screen.findByText(/عنوان باید بین/)).toBeInTheDocument();
    expect(posts(fetch)).toHaveLength(0);

    await userEvent.type(screen.getByLabelText(/عنوان مسابقه/), 'جام فارس');
    await userEvent.selectOptions(screen.getByLabelText('رشته'), 'taekwondo');
    await userEvent.type(screen.getByLabelText(/نام سالن/), 'سالن آزادی');
    await userEvent.selectOptions(screen.getByLabelText('استان'), 'pf');
    await userEvent.selectOptions(await screen.findByRole('option', { name: 'شیراز' }).then(() => screen.getByLabelText('شهر')), 'cs');
    await userEvent.type(screen.getByLabelText(/روز مسابقه/), '1405/10/30');
    fireEvent.change(screen.getByLabelText(/مهلت ثبت‌نام/), { target: { value: '1405/10/20' } });
    fireEvent.change(screen.getByLabelText('ساعت'), { target: { value: '12:00' } });
    await userEvent.type(screen.getByLabelText(/ظرفیت/), '16');
    await userEvent.click(screen.getByRole('button', { name: 'ساخت پیش‌نویس' }));
    await waitFor(() => expect(posts(fetch)).toHaveLength(1));
    const body = JSON.parse((posts(fetch)[0][1] as RequestInit).body as string);
    expect(body).toMatchObject({ title: 'جام فارس', capacity: 16, eventDate: '2027-01-20', registrationDeadline: '2027-01-10T08:30:00.000Z' });
  });

  it('a draft can be submitted for approval', async () => {
    const fetch = mockFetch({ 'GET /competitions/manage/c1': () => comp(), 'POST /competitions/manage/c1/submit': () => comp({ status: 'pending_approval' }) });
    renderAt('/club/competitions/c1', 'club_manager');
    await userEvent.click(await screen.findByRole('button', { name: 'ارسال برای تأیید' }));
    await waitFor(() => expect(posts(fetch)).toHaveLength(1));
  });

  it('registrations table records a weigh-in', async () => {
    const fetch = mockFetch({
      'GET /competitions/manage/c1': () => comp({ status: 'registration_open' }),
      'GET /competitions/manage/c1/registrations': () => ({ items: [{ id: 'r1', competitionId: 'c1', competitionTitle: 'x', eventDate: '2027-01-20', athleteId: 'a', athleteName: 'علی', payerId: 'a', birthDate: '2012-01-01', gender: 'male', declaredWeight: 50, status: 'registered', paymentStatus: 'paid', fee: 1, eligibility: 'eligible', createdAt: '' }], total: 1, page: 1, pageSize: 100 }),
      'POST /competitions/manage/c1/registrations/r1/weigh-in': () => ({}),
    });
    renderAt('/club/competitions/c1', 'club_manager');
    const input = await screen.findByLabelText('وزن رسمی علی');
    await userEvent.type(input, '49.5');
    await userEvent.click(screen.getByRole('button', { name: 'ثبت وزن' }));
    await waitFor(() => expect(posts(fetch)).toHaveLength(1));
    expect(JSON.parse((posts(fetch)[0][1] as RequestInit).body as string)).toEqual({ actualWeight: 49.5 });
  });

  it('enters and confirms a match result in a running competition', async () => {
    const match = { id: 'm1', bracketId: 'b1', categoryId: 'k', round: 1, number: 1, one: { registrationId: 'r1', athleteName: 'علی' }, two: { registrationId: 'r2', athleteName: 'رضا' }, bye: false, status: 'ready', corrections: 0 };
    const fetch = mockFetch({
      'GET /competitions/manage/c1': () => comp({ status: 'in_progress' }),
      'GET /competitions/manage/c1/registrations': () => ({ items: [], total: 0, page: 1, pageSize: 100 }),
      'GET /competitions/manage/c1/brackets': () => [{ id: 'b1', competitionId: 'c1', categoryId: 'k', categoryLabel: 'آزاد', format: 'single_elimination', size: 2, rounds: 1, byes: 0, generationVersion: 1, status: 'active', stale: false, complete: false, generatedAt: '', matches: [match] }],
      'GET /competitions/manage/c1/categories': () => [],
      'POST /competitions/matches/m1/result': () => ({ ...match, status: 'submitted' }),
    });
    renderAt('/club/competitions/c1', 'club_manager');
    await userEvent.click(await screen.findByRole('tab', { name: 'جدول‌ها و نتایج' }));
    await userEvent.click(await screen.findByRole('button', { name: 'ثبت نتیجه' }));
    const form = screen.getByRole('form', { name: /نتیجهٔ مسابقهٔ/ });
    await userEvent.type(within(form).getByLabelText('امتیاز اول'), '5');
    await userEvent.type(within(form).getByLabelText('امتیاز دوم'), '2');
    await userEvent.selectOptions(within(form).getByLabelText('برنده'), 'one');
    await userEvent.click(within(form).getByRole('button', { name: 'ذخیره' }));
    await waitFor(() => expect(posts(fetch)).toHaveLength(1));
    expect(JSON.parse((posts(fetch)[0][1] as RequestInit).body as string)).toEqual({ scoreOne: 5, scoreTwo: 2, winner: 'one' });
  });

  it('closed registration shows the preview and generates brackets', async () => {
    const fetch = mockFetch({
      'GET /competitions/manage/c1': () => comp({ status: 'registration_closed' }),
      'GET /competitions/manage/c1/registrations': () => ({ items: [], total: 0, page: 1, pageSize: 100 }),
      'GET /competitions/manage/c1/brackets': () => [],
      'GET /competitions/manage/c1/categories': () => [],
      'GET /competitions/manage/c1/preview': () => [{ categoryId: 'k', categoryLabel: 'آزاد · آقایان', athletes: 13, proposedFormat: 'single_elimination', byes: 3, matches: 12, status: 'ready' }],
      'POST /competitions/manage/c1/brackets/generate': () => ({ generated: [{ categoryId: 'k', bracketId: 'b', version: 1 }], locked: [], skipped: [] }),
    });
    renderAt('/club/competitions/c1', 'club_manager');
    await userEvent.click(await screen.findByRole('tab', { name: 'جدول‌ها و نتایج' }));
    expect(await screen.findByText('آزاد · آقایان')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'تولید جدول' }));
    await waitFor(() => expect(posts(fetch)).toHaveLength(1));
  });
});

describe('admin', () => {
  it('approval queue lists pending competitions and opens the console', async () => {
    const fetch = mockFetch({
      'GET /admin/competitions': () => ({ items: [comp({ status: 'pending_approval' })], total: 1, page: 1, pageSize: 50 }),
      'GET /competitions/manage/c1': () => comp({ status: 'pending_approval' }),
      'POST /admin/competitions/c1/approve': () => comp({ status: 'registration_open' }),
      'POST /admin/competitions/c1/reject': () => comp({ status: 'rejected' }),
    });
    const router = renderAt('/admin/competitions', 'super_admin');
    expect(fetch).toBeDefined();
    await userEvent.click(await screen.findByRole('link', { name: 'جام فارس' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/admin/competitions/c1'));
    await userEvent.click(await screen.findByRole('button', { name: 'تأیید و انتشار' }));
    await waitFor(() => expect(posts(fetch)).toHaveLength(1));
  });

  it('reject requires a reason', async () => {
    const fetch = mockFetch({ 'GET /competitions/manage/c1': () => comp({ status: 'pending_approval' }), 'POST /admin/competitions/c1/reject': () => comp({ status: 'rejected' }) });
    renderAt('/admin/competitions/c1', 'super_admin');
    await userEvent.click(await screen.findByRole('button', { name: 'رد' }));
    const send = screen.getByRole('button', { name: 'ثبت رد' });
    expect(send).toBeDisabled();
    await userEvent.type(screen.getByLabelText('دلیل'), 'اطلاعات ناقص');
    await userEvent.click(send);
    await waitFor(() => expect(posts(fetch)).toHaveLength(1));
    expect(JSON.parse((posts(fetch)[0][1] as RequestInit).body as string)).toEqual({ reason: 'اطلاعات ناقص' });
  });
});
