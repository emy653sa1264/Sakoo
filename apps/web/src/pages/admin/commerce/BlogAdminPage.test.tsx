import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { fakeAuth, mockFetch, renderPage } from '@/test/render';
import { admin } from '../test-utils';
import BlogAdminPage from './BlogAdminPage';

const upload = vi.fn();
vi.mock('@/lib/api', async (orig) => ({ ...(await orig<typeof import('@/lib/api')>()), uploadFile: (...a: unknown[]) => upload(...a) }));

vi.setConfig({ testTimeout: 30_000 });
beforeAll(() => {
  URL.createObjectURL ??= () => 'blob:x';
  URL.revokeObjectURL ??= () => {};
});
afterEach(() => {
  vi.unstubAllGlobals();
  upload.mockReset();
});

const post = (over: object = {}) => ({
  id: 'b1',
  title: 'گرم‌کردن درست قبل از تمرین کشش',
  slug: 'warm-up',
  excerpt: '',
  body: 'متن',
  category: 'سلامت',
  tags: [],
  published: false,
  createdAt: '2026-11-09T08:00:00.000Z',
  updatedAt: '2026-11-09T08:00:00.000Z',
  ...over,
});
const page = <T,>(items: T[]) => ({ items, total: items.length, page: 1, limit: 50 });
const auth = () => fakeAuth({ user: admin });
const call = (fetch: ReturnType<typeof mockFetch>, method: string) => {
  const c = fetch.mock.calls.find(([, i]) => i?.method === method);
  return c ? { path: new URL(String(c[0]), 'http://x').pathname, body: c[1]?.body ? JSON.parse(String(c[1].body)) : undefined } : undefined;
};

describe('BlogAdminPage', () => {
  it('lists drafts and publishes with the toggle', async () => {
    const fetch = mockFetch({ 'GET /admin/blog/posts': () => page([post()]), 'PATCH /admin/blog/posts/b1': (b) => post(b as object) });
    renderPage(<BlogAdminPage />, { path: '/admin/blog', auth: auth() });
    const row = await screen.findByRole('row', { name: /گرم‌کردن درست/ });
    expect(within(row).getByText('پیش‌نویس')).toBeInTheDocument();
    await userEvent.click(within(row).getByRole('switch', { name: 'انتشار' }));
    await waitFor(() => expect(call(fetch, 'PATCH')).toEqual({ path: '/api/v1/admin/blog/posts/b1', body: { published: true } }));
  });

  it('creates a post with cover, tags and publish flag', async () => {
    upload.mockResolvedValue({ id: 'c1', mime: 'image/png', size: 10, originalName: 'c.png' });
    const fetch = mockFetch({
      'GET /admin/blog/posts': () => page([]),
      'POST /admin/blog/posts': (b) => post({ id: 'b2', ...(b as object) }),
      'GET /files/c1': () => new Response('x', { headers: { 'Content-Type': 'image/png' } }),
    });
    renderPage(<BlogAdminPage />, { path: '/admin/blog', auth: auth() });
    await userEvent.click(await screen.findByRole('button', { name: 'مطلب جدید' }));
    const dialog = await screen.findByRole('dialog');
    await userEvent.type(within(dialog).getByLabelText('عنوان'), 'اسپلیت در ۱۲ هفته');
    await userEvent.type(within(dialog).getByLabelText('نامک (آدرس)'), 'split-12-weeks');
    await userEvent.type(within(dialog).getByLabelText('دسته'), 'آموزش');
    await userEvent.type(within(dialog).getByLabelText(/برچسب‌ها/), 'کشش، اسپلیت');
    await userEvent.type(within(dialog).getByLabelText(/متن مقاله/), '## شروع');
    await userEvent.upload(within(dialog).getByLabelText('بارگذاری کاور'), new File(['x'], 'c.png', { type: 'image/png' }));
    await waitFor(() => expect(upload).toHaveBeenCalled());
    await userEvent.click(within(dialog).getByRole('switch', { name: 'انتشار فوری' }));
    await userEvent.click(within(dialog).getByRole('button', { name: 'ذخیرهٔ مطلب' }));
    await waitFor(() => expect(call(fetch, 'POST')).toBeDefined());
    expect(call(fetch, 'POST')!.body).toEqual({
      title: 'اسپلیت در ۱۲ هفته',
      slug: 'split-12-weeks',
      excerpt: '',
      body: '## شروع',
      coverFileId: 'c1',
      category: 'آموزش',
      tags: ['کشش', 'اسپلیت'],
      published: true,
    });
  });

  it('shows the server error (e.g. slug taken)', async () => {
    mockFetch({
      'GET /admin/blog/posts': () => page([post()]),
      'PATCH /admin/blog/posts/b1': () => new Response(JSON.stringify({ code: 'SLUG_TAKEN', message: 'این نامک قبلاً استفاده شده است.' }), { status: 409 }),
    });
    renderPage(<BlogAdminPage />, { path: '/admin/blog', auth: auth() });
    const row = await screen.findByRole('row', { name: /گرم‌کردن درست/ });
    await userEvent.click(within(row).getByRole('button', { name: /ویرایش/ }));
    const dialog = await screen.findByRole('dialog');
    const slug = within(dialog).getByLabelText('نامک (آدرس)');
    await userEvent.clear(slug);
    await userEvent.type(slug, 'taken');
    await userEvent.click(within(dialog).getByRole('button', { name: 'ذخیرهٔ مطلب' }));
    expect(await within(dialog).findByText('این نامک قبلاً استفاده شده است.')).toBeInTheDocument();
  });
});
