import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { apiError, fakeAuth, me, mockFetch, renderPage } from '@/test/render';
import { studentFixture, studentRows } from '@/features/coach/fixtures';
import StudentsPage from './StudentsPage';
import StudentProfilePage from './StudentProfilePage';

afterEach(() => vi.unstubAllGlobals());

const auth = fakeAuth({ user: me({ roles: [{ role: 'coach', status: 'approved' }] }) });
const bodyOf = (fetch: ReturnType<typeof mockFetch>, method: string, part: string) => {
  const c = fetch.mock.calls.find(([u, i]) => String(u).includes(part) && i?.method === method);
  return c ? JSON.parse(String(c[1]!.body)) : undefined;
};

describe('StudentsPage', () => {
  it('lists the roster and filters by the search query from the URL', async () => {
    mockFetch({ 'GET /coach/students': () => studentRows });
    renderPage(<StudentsPage />, { path: '/coach/students?q=سارا', auth });
    const link = await screen.findByRole('link', { name: /سارا محمدی/ });
    expect(link).toHaveAttribute('href', '/coach/students/st1');
    expect(within(link).getByText('کمربند آبی · نونهالان')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /امیرعلی کاظمی/ })).not.toBeInTheDocument();
    await userEvent.clear(screen.getByRole('searchbox', { name: 'جستجوی شاگرد' }));
    expect(await screen.findByRole('link', { name: /امیرعلی کاظمی/ })).toBeInTheDocument();
  });
});

describe('StudentsPage — افزودن هنرجو', () => {
  it('adds a student with Persian digits normalised, then refreshes the roster', async () => {
    const u = userEvent.setup();
    let roster = studentRows;
    const fetch = mockFetch({
      'GET /coach/students': () => roster,
      'POST /coach/students': () => {
        roster = [...studentRows, { ...studentRows[0], id: 'st9', name: 'نیما احمدی' }];
        return { id: 'st9', name: 'نیما احمدی', created: true };
      },
    });
    renderPage(<StudentsPage />, { path: '/coach/students', auth });
    await screen.findByRole('link', { name: /سارا محمدی/ });
    await u.click(screen.getByRole('button', { name: 'افزودن هنرجو' }));
    const dialog = await screen.findByRole('dialog', { name: 'افزودن هنرجو' });
    await u.type(within(dialog).getByLabelText('نام'), 'نیما');
    await u.type(within(dialog).getByLabelText('نام خانوادگی'), 'احمدی');
    await u.type(within(dialog).getByLabelText('شمارهٔ موبایل هنرجو'), '۰۹۱۲۱۶۰۰۰۱۱');
    await u.type(within(dialog).getByLabelText('کد ملی'), '۰۰۸۴۵۷۵۹۴۸');
    await u.click(within(dialog).getByRole('button', { name: 'افزودن هنرجو' }));
    await waitFor(() =>
      expect(bodyOf(fetch, 'POST', '/coach/students')).toEqual({ firstName: 'نیما', lastName: 'احمدی', mobile: '09121600011', nationalId: '0084575948' }),
    );
    expect(await screen.findByRole('link', { name: /نیما احمدی/ })).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });

  it('validates before sending and shows a server conflict on the mobile field', async () => {
    const u = userEvent.setup();
    const fetch = mockFetch({
      'GET /coach/students': () => studentRows,
      'POST /coach/students': () => apiError(409, 'STUDENT_ALREADY_REGISTERED', 'این شماره قبلاً به‌عنوان هنرجو ثبت شده است.'),
    });
    renderPage(<StudentsPage />, { path: '/coach/students', auth });
    await u.click(await screen.findByRole('button', { name: 'افزودن هنرجو' }));
    const dialog = await screen.findByRole('dialog', { name: 'افزودن هنرجو' });
    await u.click(within(dialog).getByRole('button', { name: 'افزودن هنرجو' }));
    expect(within(dialog).getAllByText('حداقل ۲ حرف وارد کنید.')).toHaveLength(2);
    expect(bodyOf(fetch, 'POST', '/coach/students')).toBeUndefined();

    await u.type(within(dialog).getByLabelText('نام'), 'نیما');
    await u.type(within(dialog).getByLabelText('نام خانوادگی'), 'احمدی');
    await u.type(within(dialog).getByLabelText('شمارهٔ موبایل هنرجو'), '09121600032');
    await u.type(within(dialog).getByLabelText('کد ملی'), '0084575948');
    await u.click(within(dialog).getByRole('button', { name: 'افزودن هنرجو' }));
    expect(await within(dialog).findByText('این شماره قبلاً به‌عنوان هنرجو ثبت شده است.')).toBeInTheDocument();
    expect(within(dialog).getByLabelText('شمارهٔ موبایل هنرجو')).toHaveAttribute('aria-invalid', 'true');
  });
});

describe('StudentProfilePage', () => {
  const routes = () => ({
    'GET /coach/students/st1': () => studentFixture(),
    'PATCH /coach/students/st1': (b: unknown) => ({ id: 'st1', ...(b as object) }),
    'POST /coach/students/st1/badges': () => ({ id: 'b2', key: 'manual:x', kind: 'manual', title: 'شاگرد منظم', awardedAt: new Date().toISOString() }),
  });

  it('shows skills as arcs, badges and attendance', async () => {
    mockFetch(routes());
    renderPage(<StudentProfilePage />, { path: '/coach/students/st1', pattern: '/coach/students/:id', auth });
    expect(await screen.findByRole('heading', { level: 1, name: 'سارا محمدی' })).toBeInTheDocument();
    expect(screen.getByRole('meter', { name: 'اسپلیت ۱۸۰ درجه' })).toHaveAttribute('aria-valuenow', '96');
    expect(screen.getByText('پومسه ۳')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /ثبت پیشرفت/ })).toHaveAttribute('href', '/coach/progress?student=st1');
  });

  it('updates belt and level', async () => {
    const fetch = mockFetch(routes());
    renderPage(<StudentProfilePage />, { path: '/coach/students/st1', pattern: '/coach/students/:id', auth });
    await userEvent.selectOptions(await screen.findByLabelText('کمربند'), 'قرمز');
    await userEvent.click(screen.getByRole('button', { name: 'ذخیرهٔ کمربند و سطح' }));
    await waitFor(() => expect(bodyOf(fetch, 'PATCH', '/coach/students/st1')).toEqual({ belt: 'قرمز' }));
  });

  it('awards a manual badge', async () => {
    const fetch = mockFetch(routes());
    renderPage(<StudentProfilePage />, { path: '/coach/students/st1', pattern: '/coach/students/:id', auth });
    await userEvent.click(await screen.findByRole('button', { name: 'اعطای نشان' }));
    const dialog = await screen.findByRole('dialog');
    await userEvent.type(within(dialog).getByLabelText('عنوان نشان'), 'شاگرد منظم');
    await userEvent.click(within(dialog).getByRole('button', { name: 'صدور نشان' }));
    await waitFor(() => expect(bodyOf(fetch, 'POST', '/badges')).toEqual({ title: 'شاگرد منظم' }));
  });
});
