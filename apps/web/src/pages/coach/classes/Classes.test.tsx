import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { fakeAuth, me, mockFetch, renderPage } from '@/test/render';
import { classFixture, sessionFixture, studentRows } from '@/features/coach/fixtures';
import ClassesPage from './ClassesPage';
import ClassFormPage from './ClassFormPage';
import ClassDetailPage from './ClassDetailPage';

afterEach(() => vi.unstubAllGlobals());

const auth = fakeAuth({ user: me({ roles: [{ role: 'coach', status: 'approved' }] }) });
const disciplines = [
  { id: 'taekwondo', name: 'تکواندو' },
  { id: 'wushu', name: 'ووشو' },
];
const bodyOf = (fetch: ReturnType<typeof mockFetch>, method: string, part: string) => {
  const c = fetch.mock.calls.find(([u, i]) => String(u).includes(part) && i?.method === method);
  return c ? JSON.parse(String(c[1]!.body)) : undefined;
};

describe('ClassesPage', () => {
  it('lists active classes with schedule, capacity and fee', async () => {
    mockFetch({ 'GET /coach/classes': () => [classFixture()] });
    renderPage(<ClassesPage />, { path: '/coach/classes', auth });
    const link = await screen.findByRole('link', { name: /تکواندو نونهالان · گروه آ/ });
    expect(link).toHaveAttribute('href', '/coach/classes/c1');
    expect(within(link).getByText('۲ از ۲۴ هنرجو')).toBeInTheDocument();
    expect(within(link).getByText('۱٬۸۰۰٬۰۰۰ تومان', { exact: false })).toBeInTheDocument();
    expect(screen.getAllByRole('link', { name: /کلاس جدید/ })[0]).toHaveAttribute('href', '/coach/classes/new');
  });
});

describe('ClassFormPage', () => {
  it('creates a class with a weekly schedule', async () => {
    const fetch = mockFetch({
      'GET /reference/disciplines': () => disciplines,
      'POST /coach/classes': () => classFixture({ id: 'c9' }),
    });
    renderPage(<ClassFormPage />, { path: '/coach/classes/new', auth });
    await userEvent.type(screen.getByLabelText('عنوان کلاس'), 'ووشو بزرگسالان');
    await screen.findByRole('option', { name: 'ووشو' });
    await userEvent.selectOptions(screen.getByLabelText('رشتهٔ ورزشی'), 'wushu');
    await userEvent.click(screen.getByRole('button', { name: 'شنبه' }));
    await userEvent.click(screen.getByRole('button', { name: 'دوشنبه' }));
    expect(screen.getByLabelText('ظرفیت')).toHaveValue('۲۰');
    await userEvent.clear(screen.getByLabelText('ظرفیت'));
    await userEvent.type(screen.getByLabelText('ظرفیت'), '۱۶');
    await userEvent.type(screen.getByLabelText('شهریهٔ ماهانه (تومان)'), '1500000');
    await userEvent.click(screen.getByRole('button', { name: 'ساخت کلاس' }));
    await waitFor(() => expect(screen.getByTestId('where')).toHaveTextContent('/coach/classes/c9'));
    expect(bodyOf(fetch, 'POST', '/coach/classes')).toEqual({
      title: 'ووشو بزرگسالان',
      disciplineId: 'wushu',
      schedule: [
        { weekday: 0, start: '16:00', end: '17:30' },
        { weekday: 2, start: '16:00', end: '17:30' },
      ],
      capacity: 16,
      feeToman: 1500000,
    });
  });

  it('blocks submit without a schedule', async () => {
    const fetch = mockFetch({ 'GET /reference/disciplines': () => disciplines });
    renderPage(<ClassFormPage />, { path: '/coach/classes/new', auth });
    await userEvent.type(screen.getByLabelText('عنوان کلاس'), 'کلاس');
    await userEvent.click(screen.getByRole('button', { name: 'ساخت کلاس' }));
    expect(await screen.findByText('دست‌کم یک روز در هفته انتخاب کنید.')).toBeInTheDocument();
    expect(fetch.mock.calls.some(([, i]) => i?.method === 'POST')).toBe(false);
  });

  it('edits only the changed fields', async () => {
    const fetch = mockFetch({
      'GET /reference/disciplines': () => disciplines,
      'GET /coach/classes/c1': () => classFixture(),
      'PATCH /coach/classes/c1': () => classFixture({ capacity: 30 }),
    });
    renderPage(<ClassFormPage />, { path: '/coach/classes/c1/edit', pattern: '/coach/classes/:id/edit', auth });
    const cap = await screen.findByLabelText('ظرفیت');
    await waitFor(() => expect(cap).toHaveValue('۲۴'));
    expect(screen.getByLabelText('شهریهٔ ماهانه (تومان)')).toHaveValue('۱۸۰۰۰۰۰');
    await userEvent.clear(cap);
    await userEvent.type(cap, '30');
    await userEvent.click(screen.getByRole('button', { name: 'ذخیرهٔ تغییرات' }));
    await waitFor(() => expect(screen.getByTestId('where')).toHaveTextContent('/coach/classes/c1'));
    expect(bodyOf(fetch, 'PATCH', '/coach/classes/c1')).toEqual({ capacity: 30 });
  });
});

describe('ClassDetailPage', () => {
  const routes = (fetchOver = {}) => ({
    'GET /coach/classes/c1': () => classFixture({ students: [{ id: 'st1', name: 'سارا محمدی' }], studentCount: 1 }),
    'GET /coach/classes/c1/sessions': () => [{ ...sessionFixture(), recorded: true, counts: { present: 14, late: 1, absent: 1 } }],
    'GET /coach/students': () => studentRows,
    'GET /coach/programs': () => [],
    'POST /coach/classes/c1/students': () => classFixture(),
    'POST /coach/classes/c1/sessions': () => sessionFixture({ id: 's7' }),
    ...fetchOver,
  });

  it('shows the roster and enrols more of the coach’s students', async () => {
    const fetch = mockFetch(routes());
    renderPage(<ClassDetailPage />, { path: '/coach/classes/c1', pattern: '/coach/classes/:id', auth });
    const roster = await screen.findByRole('region', { name: /هنرجویان کلاس/ });
    expect(within(roster).getByRole('link', { name: /سارا محمدی/ })).toHaveAttribute('href', '/coach/students/st1');
    await userEvent.click(within(roster).getByRole('button', { name: /افزودن هنرجو/ }));
    const dialog = await screen.findByRole('dialog');
    await userEvent.click(within(dialog).getByRole('checkbox', { name: /امیرعلی کاظمی/ }));
    await userEvent.click(within(dialog).getByRole('button', { name: /افزودن ۱ هنرجو/ }));
    await waitFor(() => expect(bodyOf(fetch, 'POST', '/coach/classes/c1/students')).toEqual({ studentIds: ['st2'] }));
  });

  it('starts today’s session and goes to attendance', async () => {
    mockFetch(routes());
    renderPage(<ClassDetailPage />, { path: '/coach/classes/c1', pattern: '/coach/classes/:id', auth });
    await userEvent.click(await screen.findByRole('button', { name: 'حضور و غیاب امروز' }));
    await waitFor(() => expect(screen.getByTestId('where')).toHaveTextContent('/coach/attendance/s7'));
  });
});
