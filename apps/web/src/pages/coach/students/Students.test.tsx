import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { fakeAuth, me, mockFetch, renderPage } from '@/test/render';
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
