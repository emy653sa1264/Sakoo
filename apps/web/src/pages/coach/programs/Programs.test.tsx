import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { fakeAuth, me, mockFetch, renderPage } from '@/test/render';
import { classFixture, programFixture, templatesFixture } from '@/features/coach/fixtures';
import ProgramsPage from './ProgramsPage';
import ProgramNewPage from './ProgramNewPage';
import ProgramDetailPage from './ProgramDetailPage';

afterEach(() => vi.unstubAllGlobals());

const auth = fakeAuth({ user: me({ roles: [{ role: 'coach', status: 'approved' }] }) });
const bodyOf = (fetch: ReturnType<typeof mockFetch>, method: string, part: string) => {
  const c = fetch.mock.calls.find(([u, i]) => String(u).includes(part) && i?.method === method);
  return c ? JSON.parse(String(c[1]!.body)) : undefined;
};
const summary = () => {
  const { items, ...rest } = programFixture();
  return { ...rest, itemCount: items.length };
};

describe('ProgramsPage', () => {
  it('lists programs with their current week', async () => {
    mockFetch({ 'GET /coach/programs': () => [summary()] });
    renderPage(<ProgramsPage />, { path: '/coach/programs', auth });
    const link = await screen.findByRole('link', { name: /نونهالان · پایه/ });
    expect(link).toHaveAttribute('href', '/coach/programs/p1');
    expect(within(link).getByText('هفتهٔ ۵ از ۱۲')).toBeInTheDocument();
    expect(screen.getAllByRole('link', { name: /برنامهٔ جدید/ })[0]).toHaveAttribute('href', '/coach/programs/new');
  });
});

describe('ProgramNewPage (board 05)', () => {
  it('filters templates by discipline and starts from the chosen one', async () => {
    const fetch = mockFetch({
      'GET /training/templates': () => templatesFixture,
      'POST /coach/programs': () => programFixture({ id: 'p9' }),
    });
    renderPage(<ProgramNewPage />, { path: '/coach/programs/new', auth });
    expect(await screen.findByRole('heading', { name: 'از کدام قالب شروع کنیم؟' })).toBeInTheDocument();
    await userEvent.click(await screen.findByRole('button', { name: 'ووشو' }));
    expect(screen.queryByRole('radio', { name: /نونهالان · پایه/ })).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('radio', { name: /ووشو پایه/ }));
    await userEvent.click(screen.getByRole('button', { name: 'استفاده از قالب ووشو پایه' }));
    await waitFor(() => expect(screen.getByTestId('where')).toHaveTextContent('/coach/programs/p9'));
    expect(bodyOf(fetch, 'POST', '/coach/programs')).toEqual({ templateId: 'wushu-basic' });
  });

  it('builds a blank program', async () => {
    const fetch = mockFetch({
      'GET /training/templates': () => templatesFixture,
      'GET /reference/disciplines': () => [{ id: 'taekwondo', name: 'تکواندو' }],
      'POST /coach/programs': () => programFixture({ id: 'p10' }),
    });
    renderPage(<ProgramNewPage />, { path: '/coach/programs/new', auth });
    await userEvent.click(await screen.findByRole('radio', { name: /برنامهٔ خالی/ }));
    await userEvent.type(screen.getByLabelText('عنوان برنامه'), 'آمادگی مسابقه');
    await screen.findByRole('option', { name: 'تکواندو' });
    await userEvent.selectOptions(screen.getByLabelText('رشتهٔ ورزشی'), 'taekwondo');
    await userEvent.click(screen.getByRole('button', { name: 'ساخت برنامهٔ خالی' }));
    await waitFor(() => expect(screen.getByTestId('where')).toHaveTextContent('/coach/programs/p10'));
    expect(bodyOf(fetch, 'POST', '/coach/programs')).toEqual({
      title: 'آمادگی مسابقه',
      disciplineId: 'taekwondo',
      weeks: 8,
      sessionsPerWeek: 3,
      items: [],
    });
  });
});

describe('ProgramDetailPage', () => {
  const routes = () => ({
    'GET /coach/programs/p1': () => programFixture(),
    'GET /coach/classes': () => [classFixture()],
    'POST /coach/programs/p1/assign': () => programFixture({ classIds: ['c1'] }),
    'PATCH /coach/programs/p1': (b: unknown) => programFixture(b as object),
  });

  it('shows this week’s items and assigns the program to a class', async () => {
    const fetch = mockFetch(routes());
    renderPage(<ProgramDetailPage />, { path: '/coach/programs/p1', pattern: '/coach/programs/:id', auth });
    expect(await screen.findByRole('heading', { level: 1, name: 'نونهالان · پایه' })).toBeInTheDocument();
    expect(screen.getByText('هفتهٔ ۵ از ۱۲')).toBeInTheDocument();
    const list = screen.getByRole('list', { name: 'تمرین‌های هفتهٔ ۵' });
    expect(within(list).getByText('گرم‌کردن پویا')).toBeInTheDocument();
    expect(within(list).queryByText('پومسه ۲')).not.toBeInTheDocument();
    const assign = screen.getByRole('region', { name: 'اختصاص به کلاس' });
    await userEvent.click(await within(assign).findByRole('checkbox', { name: /تکواندو نونهالان/ }));
    await userEvent.click(within(assign).getByRole('button', { name: 'اختصاص برنامه' }));
    await waitFor(() => expect(bodyOf(fetch, 'POST', '/assign')).toEqual({ classIds: ['c1'] }));
  });

  it('adds an exercise to the selected week', async () => {
    const fetch = mockFetch(routes());
    renderPage(<ProgramDetailPage />, { path: '/coach/programs/p1', pattern: '/coach/programs/:id', auth });
    await userEvent.type(await screen.findByLabelText('تمرین جدید'), 'کشش پروانه');
    await userEvent.click(screen.getByRole('button', { name: 'افزودن تمرین' }));
    await waitFor(() => expect(bodyOf(fetch, 'PATCH', '/coach/programs/p1')).toBeDefined());
    const items = bodyOf(fetch, 'PATCH', '/coach/programs/p1').items;
    expect(items).toHaveLength(4);
    expect(items[3]).toEqual({ week: 5, title: 'کشش پروانه' });
    expect(items[0]).toEqual({ week: 5, title: 'گرم‌کردن پویا', durationMin: 10 });
  });

  it('reads the minutes typed with Arabic-Indic digits', async () => {
    const fetch = mockFetch(routes());
    renderPage(<ProgramDetailPage />, { path: '/coach/programs/p1', pattern: '/coach/programs/:id', auth });
    await userEvent.type(await screen.findByLabelText('تمرین جدید'), 'کشش پروانه');
    await userEvent.type(screen.getByPlaceholderText('دقیقه'), '١٥');
    await userEvent.click(screen.getByRole('button', { name: 'افزودن تمرین' }));
    await waitFor(() => expect(bodyOf(fetch, 'PATCH', '/coach/programs/p1')).toBeDefined());
    expect(bodyOf(fetch, 'PATCH', '/coach/programs/p1').items[3]).toEqual({ week: 5, title: 'کشش پروانه', durationMin: 15 });
  });
});
