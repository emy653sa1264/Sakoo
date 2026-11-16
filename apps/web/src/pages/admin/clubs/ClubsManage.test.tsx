import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { club } from '@/features/clubs/fixtures';
import type { AdminProClub } from '@/features/clubs/types';
import { routes } from '@/routes/router';
import { apiError, fakeAuth, mockFetch, renderPage } from '@/test/render';
import { admin, adminRoutes, json, mockApi, renderRoutes } from '../test-utils';
import ClubFormPage from './ClubFormPage';
import ClubsManagePage from './ClubsManagePage';

const toast = vi.hoisted(() => ({ success: vi.fn(), info: vi.fn(), error: vi.fn() }));
vi.mock('sonner', async (orig) => ({ ...(await orig<typeof import('sonner')>()), toast }));

vi.setConfig({ testTimeout: 30_000 });
beforeAll(() => {
  URL.createObjectURL ??= () => 'blob:x';
  URL.revokeObjectURL ??= () => {};
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

const adminClub = (over: Partial<AdminProClub> = {}): AdminProClub => ({ ...club(), prefixLocked: false, ...over });
const draft = adminClub({ id: 'c2', slug: 'bridge', title: 'کلوب پل کامل', certificatePrefix: 'SK-BR', level: 'پل کامل', fee: 0, reviewDays: 10, published: false });
const auth = () => fakeAuth({ user: admin });
const sent = (fetch: ReturnType<typeof mockFetch>, method: string) => {
  const c = fetch.mock.calls.find(([, i]) => i?.method === method);
  return c ? { path: new URL(String(c[0]), 'http://x').pathname, body: JSON.parse(String(c[1]!.body)) } : undefined;
};

describe('ClubsManagePage', () => {
  it('lists every club with level, fee, review days and a published/draft badge', async () => {
    mockFetch({ 'GET /admin/professional-clubs': () => [adminClub(), draft] });
    renderPage(<ClubsManagePage />, { path: '/admin/clubs/manage', auth: auth() });
    expect(screen.getByRole('heading', { level: 1, name: 'مدیریت کلوب‌ها' })).toBeInTheDocument();
    const rows = await screen.findAllByRole('row');
    const first = within(rows[1]);
    expect(first.getByRole('link', { name: 'کلوب ۱۸۰ درجه‌ای‌ها' })).toHaveAttribute('href', '/admin/clubs/manage/c180');
    expect(first.getByText('اسپلیت کامل ۱۸۰ درجه')).toBeInTheDocument();
    expect(first.getByText('۴۹۰٬۰۰۰ تومان')).toBeInTheDocument();
    expect(first.getByText('۷ روز')).toBeInTheDocument();
    expect(first.getByText('منتشرشده')).toBeInTheDocument();
    const second = within(rows[2]);
    expect(second.getByText('رایگان')).toBeInTheDocument();
    expect(second.getByText('پیش‌نویس')).toBeInTheDocument();
    expect(second.getByRole('link', { name: 'ویرایش کلوب پل کامل' })).toHaveAttribute('href', '/admin/clubs/manage/c2');
    expect(screen.getByRole('link', { name: 'افزودن کلوب' })).toHaveAttribute('href', '/admin/clubs/manage/new');
    expect(screen.getByRole('link', { name: 'داوری ویدیو' })).toHaveAttribute('href', '/admin/clubs');
  });

  it('publishes a draft from the list and refreshes admin + public club lists', async () => {
    const fetch = mockFetch({
      'GET /admin/professional-clubs': () => [draft],
      'PATCH /admin/professional-clubs/c2': (b) => ({ ...draft, ...(b as object) }),
    });
    const { client } = renderPage(<ClubsManagePage />, { path: '/admin/clubs/manage', auth: auth() });
    const spy = vi.spyOn(client, 'invalidateQueries');
    await userEvent.click(await screen.findByRole('switch', { name: 'انتشار کلوب پل کامل' }));
    await waitFor(() => expect(sent(fetch, 'PATCH')).toEqual({ path: '/api/v1/admin/professional-clubs/c2', body: { published: true } }));
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith('«کلوب پل کامل» منتشر شد.'));
    expect(spy).toHaveBeenCalledWith({ queryKey: ['admin', 'pro-clubs'] });
    expect(spy).toHaveBeenCalledWith({ queryKey: ['pro-clubs'] });
  });
});

describe('ClubFormPage', () => {
  const fill = async (label: string | RegExp, value: string) => {
    const el = screen.getByLabelText(label);
    await userEvent.clear(el);
    if (value) await userEvent.type(el, value);
  };

  it('creates a club from Persian digits and one-item-per-line lists', async () => {
    const fetch = mockFetch({
      'GET /admin/professional-clubs': () => [],
      'POST /admin/professional-clubs': (b) => adminClub({ id: 'new1', ...(b as object) }),
    });
    const { client } = renderPage(<ClubFormPage />, { path: '/admin/clubs/manage/new', pattern: '/admin/clubs/manage/new', auth: auth() });
    const spy = vi.spyOn(client, 'invalidateQueries');
    expect(screen.getByRole('heading', { level: 1, name: 'کلوب جدید' })).toBeInTheDocument();
    await fill('عنوان', 'کلوب پل کامل');
    await fill('شناسهٔ نشانی (slug)', 'Bridge-۱');
    await fill('پیشوند شمارهٔ گواهی', 'sk-br');
    await fill('سطح (روی گواهی نوشته می‌شود)', 'پل کامل از حالت ایستاده');
    await fill('توضیحات', 'پل کامل را بدون کمک دست اجرا و ثبت کنید.');
    await fill('حق عضویت', '۲۵۰۰۰۰');
    await fill('مهلت داوری (روز)', '۱۴');
    await fill(/شرایط عضویت/, 'اجرای پل از حالت ایستاده\n\nحفظ حالت ۵ ثانیه');
    await fill(/استانداردهای ویدیو/, 'دوربین ثابت از پهلو');
    await userEvent.click(screen.getByRole('switch', { name: 'انتشار در سایت' }));
    await userEvent.click(screen.getByRole('button', { name: 'ساخت کلوب' }));

    await waitFor(() => expect(sent(fetch, 'POST')).toBeDefined());
    expect(sent(fetch, 'POST')!.body).toEqual({
      title: 'کلوب پل کامل',
      slug: 'bridge-1',
      certificatePrefix: 'SK-BR',
      level: 'پل کامل از حالت ایستاده',
      description: 'پل کامل را بدون کمک دست اجرا و ثبت کنید.',
      fee: 250000,
      reviewDays: 14,
      requirements: ['اجرای پل از حالت ایستاده', 'حفظ حالت ۵ ثانیه'],
      videoStandards: ['دوربین ثابت از پهلو'],
      published: true,
    });
    expect(await screen.findByTestId('where')).toHaveTextContent('/admin/clubs/manage');
    expect(toast.success).toHaveBeenCalledWith('کلوب «کلوب پل کامل» ساخته شد.');
    expect(spy).toHaveBeenCalledWith({ queryKey: ['pro-clubs'] });
    expect(spy).toHaveBeenCalledWith({ queryKey: ['admin', 'pro-clubs'] });
  });

  it('shows validation errors on the right fields and sends nothing', async () => {
    const fetch = mockFetch({ 'GET /admin/professional-clubs': () => [] });
    renderPage(<ClubFormPage />, { path: '/admin/clubs/manage/new', pattern: '/admin/clubs/manage/new', auth: auth() });
    await fill('عنوان', 'ک');
    await fill('شناسهٔ نشانی (slug)', 'باشگاه');
    await fill('پیشوند شمارهٔ گواهی', 'S');
    await fill('مهلت داوری (روز)', '۹۰');
    await fill(/شرایط عضویت/, 'شرط درست\nx');
    await userEvent.click(screen.getByRole('button', { name: 'ساخت کلوب' }));

    expect(await screen.findByText('عنوان باید ۲ تا ۸۰ نویسه باشد.')).toBeInTheDocument();
    expect(screen.getByLabelText('شناسهٔ نشانی (slug)')).toHaveAccessibleDescription('شناسه نشانی فقط حروف کوچک انگلیسی، عدد و خط تیره.');
    expect(screen.getByLabelText('پیشوند شمارهٔ گواهی')).toHaveAccessibleDescription('پیشوند گواهی معتبر نیست.');
    expect(screen.getByLabelText('حق عضویت')).toHaveAccessibleDescription('حق عضویت را به تومان وارد کنید (برای کلوب رایگان ۰).');
    expect(screen.getByLabelText('مهلت داوری (روز)')).toHaveAccessibleDescription('مهلت داوری عددی بین ۱ تا ۶۰ روز است.');
    expect(screen.getByLabelText(/شرایط عضویت/)).toHaveAccessibleDescription(/^مورد ۲: هر مورد ۲ تا ۲۰۰ نویسه/);
    expect(fetch.mock.calls.some(([, i]) => i?.method === 'POST')).toBe(false);
  });

  it('edits a club by sending only the changed fields', async () => {
    const fetch = mockFetch({
      'GET /admin/professional-clubs': () => [adminClub(), draft],
      'PATCH /admin/professional-clubs/c180': (b) => adminClub(b as object),
    });
    renderPage(<ClubFormPage />, { path: '/admin/clubs/manage/c180', pattern: '/admin/clubs/manage/:clubId', auth: auth() });
    expect(await screen.findByRole('heading', { level: 1, name: 'ویرایش کلوب ۱۸۰ درجه‌ای‌ها' })).toBeInTheDocument();
    expect(screen.getByLabelText('حق عضویت')).toHaveValue('۴۹۰٬۰۰۰');
    await fill('حق عضویت', '550000');
    await fill(/استانداردهای ویدیو/, 'دوربین ثابت، در ارتفاع لگن و از روبه‌رو');
    await fill(/عنوان انگلیسی/, '');
    await userEvent.click(screen.getByRole('button', { name: 'ذخیرهٔ تغییرات' }));

    await waitFor(() => expect(sent(fetch, 'PATCH')).toBeDefined());
    expect(sent(fetch, 'PATCH')).toEqual({
      path: '/api/v1/admin/professional-clubs/c180',
      body: { fee: 550000, videoStandards: ['دوربین ثابت، در ارتفاع لگن و از روبه‌رو'], englishTitle: '' },
    });
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith('تغییرات «کلوب ۱۸۰ درجه‌ای‌ها» ذخیره شد.'));
  });

  it('saving with no changes sends nothing', async () => {
    const fetch = mockFetch({ 'GET /admin/professional-clubs': () => [adminClub()] });
    renderPage(<ClubFormPage />, { path: '/admin/clubs/manage/c180', pattern: '/admin/clubs/manage/:clubId', auth: auth() });
    await userEvent.click(await screen.findByRole('button', { name: 'ذخیرهٔ تغییرات' }));
    expect(await screen.findByTestId('where')).toHaveTextContent('/admin/clubs/manage');
    expect(toast.info).toHaveBeenCalledWith('تغییری برای ذخیره نبود.');
    expect(fetch.mock.calls.some(([, i]) => i?.method === 'PATCH')).toBe(false);
  });

  it('puts a duplicate-slug server error on the slug field', async () => {
    mockFetch({
      'GET /admin/professional-clubs': () => [adminClub(), draft],
      'PATCH /admin/professional-clubs/c2': () => apiError(409, 'CLUB_SLUG_TAKEN', 'این نشانی برای کلوب دیگری ثبت شده است.'),
    });
    renderPage(<ClubFormPage />, { path: '/admin/clubs/manage/c2', pattern: '/admin/clubs/manage/:clubId', auth: auth() });
    await screen.findByRole('heading', { level: 1, name: 'ویرایش کلوب پل کامل' });
    await fill('شناسهٔ نشانی (slug)', '180');
    await userEvent.click(screen.getByRole('button', { name: 'ذخیرهٔ تغییرات' }));
    await waitFor(() => expect(screen.getByLabelText('شناسهٔ نشانی (slug)')).toHaveAccessibleDescription('این نشانی برای کلوب دیگری ثبت شده است.'));
    expect(screen.getByLabelText('شناسهٔ نشانی (slug)')).toHaveAttribute('aria-invalid', 'true');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('puts a duplicate-prefix server error on the prefix field', async () => {
    mockFetch({
      'GET /admin/professional-clubs': () => [],
      'POST /admin/professional-clubs': () => apiError(409, 'CERTIFICATE_PREFIX_TAKEN', 'این پیشوند گواهی برای کلوب دیگری ثبت شده است.'),
    });
    renderPage(<ClubFormPage />, { path: '/admin/clubs/manage/new', pattern: '/admin/clubs/manage/new', auth: auth() });
    await fill('عنوان', 'کلوب پل کامل');
    await fill('شناسهٔ نشانی (slug)', 'bridge');
    await fill('پیشوند شمارهٔ گواهی', 'SK-180');
    await fill('سطح (روی گواهی نوشته می‌شود)', 'پل کامل');
    await fill('توضیحات', 'پل کامل را بدون کمک دست اجرا کنید.');
    await fill('حق عضویت', '0');
    await userEvent.click(screen.getByRole('button', { name: 'ساخت کلوب' }));
    await waitFor(() => expect(screen.getByLabelText('پیشوند شمارهٔ گواهی')).toHaveAccessibleDescription('این پیشوند گواهی برای کلوب دیگری ثبت شده است.'));
  });

  it('makes the certificate prefix read-only once the club issued certificates', async () => {
    mockFetch({ 'GET /admin/professional-clubs': () => [adminClub({ prefixLocked: true })] });
    renderPage(<ClubFormPage />, { path: '/admin/clubs/manage/c180', pattern: '/admin/clubs/manage/:clubId', auth: auth() });
    const prefix = await screen.findByLabelText('پیشوند شمارهٔ گواهی');
    expect(prefix).toHaveAttribute('readonly');
    expect(prefix).toHaveAccessibleDescription('این کلوب گواهی صادر کرده است؛ پیشوند دیگر قابل تغییر نیست.');
  });

  it('shows not-found for an unknown club id', async () => {
    mockFetch({ 'GET /admin/professional-clubs': () => [adminClub()] });
    renderPage(<ClubFormPage />, { path: '/admin/clubs/manage/zzz', pattern: '/admin/clubs/manage/:clubId', auth: auth() });
    expect(await screen.findByText('کلوب یافت نشد')).toBeInTheDocument();
  });
});

describe('club admin routing', () => {
  const api = () =>
    mockApi(
      ...adminRoutes(),
      (u) => (u.pathname === '/api/v1/admin/professional-clubs' ? json(200, [adminClub(), draft]) : undefined),
      (u) => (u.pathname === '/api/v1/admin/club-memberships' ? json(200, { items: [], total: 0, page: 1, limit: 20 }) : undefined),
      (u) => (u.pathname === '/api/v1/admin/club-memberships/m1' ? json(404, { code: 'MEMBERSHIP_NOT_FOUND', message: 'عضویت یافت نشد.' }) : undefined),
      (u) => (u.pathname.startsWith('/api/v1/admin/') ? json(200, {}) : undefined),
    );

  it.each([
    ['/admin/clubs/manage', 'مدیریت کلوب‌ها'],
    ['/admin/clubs/manage/new', 'کلوب جدید'],
    ['/admin/clubs/manage/c2', 'ویرایش کلوب پل کامل'],
    ['/admin/clubs', 'داوری ویدیوی کلوب‌ها'],
  ])('%s renders its page', async (path, title) => {
    api();
    renderRoutes(routes, path);
    expect(await screen.findByRole('heading', { level: 1, name: title }, { timeout: 8000 })).toBeInTheDocument();
  });

  it('/admin/clubs/:id still reaches the membership review page', async () => {
    const fetch = api();
    renderRoutes(routes, '/admin/clubs/m1');
    await waitFor(() => expect(fetch.mock.calls.some(([u]) => String(u).includes('/admin/club-memberships/m1'))).toBe(true), { timeout: 8000 });
    expect(fetch.mock.calls.some(([u]) => String(u).includes('/admin/professional-clubs'))).toBe(false);
  });

  it('the review queue links to club management', async () => {
    api();
    renderRoutes(routes, '/admin/clubs');
    const link = await screen.findByRole('link', { name: 'مدیریت کلوب‌ها' }, { timeout: 8000 });
    expect(link).toHaveAttribute('href', '/admin/clubs/manage');
  });
});
