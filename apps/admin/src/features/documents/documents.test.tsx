import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient } from '@tanstack/react-query';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { HEALTH, json, meAs, renderApp, stubApi, userOf, type Call, type Handler } from '@/test-utils';

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const SEARCH = 'POST /api/admin/documents/search';
const BYUSER = 'GET /api/admin/documents/by-user/u9';
const URLK = 'GET /api/admin/documents/d1/url';
const APPROVE = 'POST /api/admin/documents/d1/approve';
const REJECT = 'POST /api/admin/documents/d1/reject';
const SIGNED = 'https://files.example.test/obj/abc?X-Sig=SECRETSIG';
const inMinutes = (ms: number) => new Date(Date.now() + ms).toISOString();

const row = {
  id: 'd1',
  type: 'national_card',
  status: 'uploaded',
  userId: 'u9',
  userFullName: 'سارا محمدی',
  role: 'trainer',
  province: 'تهران',
  sport: 'کاراته',
  uploadedAt: '2026-03-21T12:00:00.000Z',
};
const doc = (over: Record<string, unknown> = {}) => ({
  id: 'd1',
  type: 'national_card',
  status: 'uploaded',
  uploadedAt: '2026-03-21T12:00:00.000Z',
  sizeBytes: 1234,
  mime: 'image/jpeg',
  ...over,
});
const byUser = (over: Record<string, unknown> = {}) => ({
  required: ['profile_photo', 'national_card', 'coaching_certificate'],
  optional: ['other'],
  documents: [doc(), doc({ id: 'd2', type: 'profile_photo', status: 'approved', mime: 'image/png' })],
  ...over,
});
const page = (items: unknown[]) => ({ items, total: items.length, page: 1, pageSize: 20 });
const GEO = {
  'GET /api/geo/provinces': () => json(200, [{ id: 'p1', name: 'تهران' }, { id: 'p2', name: 'فارس' }]),
  'GET /api/sports': () => json(200, [{ id: 's1', name: 'کاراته' }]),
};
const base = (extra: Record<string, Handler> = {}, role = 'super_admin') => ({
  ...HEALTH,
  ...meAs(userOf(role)),
  ...GEO,
  [SEARCH]: () => json(200, page([row])),
  [BYUSER]: () => json(200, byUser()),
  [URLK]: () => json(200, { url: SIGNED, expiresAt: inMinutes(300_000) }),
  ...extra,
});
const bodies = (calls: Call[]) => calls.filter((c) => `${c.method} ${c.path}` === SEARCH).map((c) => JSON.parse(c.body ?? 'null'));
const urlCalls = (calls: Call[]) => calls.filter((c) => c.path.endsWith('/url')).length;
const PANEL = '/documents/u9/d1';

describe('documents queue', () => {
  it('defaults to the review queue (status uploaded) via POST and shows only safe columns', async () => {
    const { calls } = stubApi(base());
    renderApp('/documents');
    const link = await screen.findByRole('link', { name: 'کارت ملی' });
    expect(bodies(calls)[0]).toEqual({ status: 'uploaded', page: 1, pageSize: 20 });
    const tr = link.closest('tr')!;
    for (const t of ['سارا محمدی', 'مربی', 'تهران', 'کاراته']) expect(within(tr).getByText(t)).toBeInTheDocument();
    expect(tr.textContent).toMatch(/[۰-۹]/);
    expect(urlCalls(calls)).toBe(0);
    expect(link).toHaveAttribute('href', PANEL);
  });

  it('filters build exact bodies and sync only non-PII params; «همه» removes the status', async () => {
    const u = userEvent.setup();
    const { calls } = stubApi(base());
    renderApp('/documents');
    await screen.findByRole('link', { name: 'کارت ملی' });
    await u.selectOptions(screen.getByLabelText('وضعیت'), 'rejected');
    await waitFor(() => expect(bodies(calls).at(-1)).toMatchObject({ status: 'rejected' }));
    await u.selectOptions(screen.getByLabelText('وضعیت'), 'all');
    await u.selectOptions(screen.getByLabelText('نقش'), 'trainer');
    await u.click(within(screen.getByRole('group', { name: 'استان' })).getByLabelText('تهران'));
    await u.click(within(screen.getByRole('group', { name: 'رشته' })).getByLabelText('کاراته'));
    await waitFor(() =>
      expect(bodies(calls).at(-1)).toEqual({ role: 'trainer', provinceIds: ['p1'], sportIds: ['s1'], page: 1, pageSize: 20 }),
    );
    expect(screen.getByTestId('loc').textContent).toBe('/documents?status=all&role=trainer&province=p1&sport=s1');
  });

  it('filters are restored from the URL', async () => {
    const { calls } = stubApi(base());
    renderApp('/documents?status=approved&role=referee&page=2');
    await screen.findByRole('link', { name: 'کارت ملی' });
    expect(bodies(calls)[0]).toEqual({ status: 'approved', role: 'referee', page: 2, pageSize: 20 });
  });

  it('empty result shows EmptyState whose action returns to the review queue', async () => {
    const u = userEvent.setup();
    const { calls } = stubApi(base({ [SEARCH]: () => json(200, page([])) }));
    renderApp('/documents?status=rejected');
    await u.click(await screen.findByRole('button', { name: 'نمایش صف بررسی' }));
    await waitFor(() => expect(bodies(calls).at(-1)).toEqual({ status: 'uploaded', page: 1, pageSize: 20 }));
  });

  it('a schema mismatch is an ErrorState and retry refetches', async () => {
    const u = userEvent.setup();
    let n = 0;
    stubApi(base({ [SEARCH]: () => (n++ === 0 ? json(200, page([{ id: 'x' }])) : json(200, page([row]))) }));
    renderApp('/documents');
    await u.click(await screen.findByRole('button', { name: 'تلاش دوباره' }));
    expect(await screen.findByRole('link', { name: 'کارت ملی' })).toBeInTheDocument();
  });

  it('non documents-admin staff see Forbidden and NO documents request is made', async () => {
    const { calls } = stubApi(base({}, 'finance_admin'));
    renderApp('/documents');
    expect(await screen.findByText(/دسترسی/)).toBeInTheDocument();
    expect(calls.filter((c) => c.path.startsWith('/api/admin/documents'))).toHaveLength(0);
  });

  it('a server 403 on the queue shows Forbidden', async () => {
    stubApi(base({ [SEARCH]: () => json(403, { code: 'FORBIDDEN', message: 'x' }) }));
    renderApp('/documents');
    expect(await screen.findByText(/دسترسی/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'تلاش دوباره' })).not.toBeInTheDocument();
  });

  it('never renders a national ID or filename even if the server sent one', async () => {
    stubApi(base({ [SEARCH]: () => json(200, page([{ ...row, nationalId: '0013542419', fileName: 'secret.jpg' }])) }));
    renderApp('/documents');
    await screen.findByRole('link', { name: 'کارت ملی' });
    expect(document.body.textContent).not.toMatch(/0013542419|secret\.jpg/);
  });
});

describe('review panel and checklist', () => {
  it('opening the panel loads the checklist but does NOT request the signed URL', async () => {
    const { calls } = stubApi(base());
    renderApp(PANEL);
    expect(await screen.findByRole('button', { name: 'مشاهدهٔ مدرک' })).toBeInTheDocument();
    const list = screen.getByRole('list', { name: 'مدارک الزامی' });
    expect(within(list).getAllByRole('listitem')).toHaveLength(3);
    const missing = within(list).getByText('گواهینامه مربیگری').closest('li')!;
    expect(within(missing).getByText('ارسال نشده')).toBeInTheDocument();
    expect(within(list).getByText('عکس پروفایل').closest('li')!).toHaveTextContent('تأیید شده');
    expect(screen.getByRole('link', { name: 'مشاهدهٔ پروندهٔ کاربر' })).toHaveAttribute('href', '/users/u9');
    expect(urlCalls(calls)).toBe(0);
  });

  it('an unknown document id shows a not-found state', async () => {
    stubApi(base());
    renderApp('/documents/u9/zzz');
    expect(await screen.findByText('مدرک یافت نشد')).toBeInTheDocument();
  });

  it('a malformed by-user answer is an ErrorState', async () => {
    stubApi(base({ [BYUSER]: () => json(200, { required: 'x' }) }));
    renderApp(PANEL);
    expect(await screen.findByRole('button', { name: 'تلاش دوباره' })).toBeInTheDocument();
  });
});

describe('viewer', () => {
  it('requests the signed URL only on the explicit click; image attrs are safe; closing clears everything', async () => {
    const u = userEvent.setup();
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const { calls } = stubApi(base());
    renderApp(PANEL, client);
    const open = await screen.findByRole('button', { name: 'مشاهدهٔ مدرک' });
    expect(urlCalls(calls)).toBe(0);
    await u.click(open);
    const img = await screen.findByRole('img');
    expect(urlCalls(calls)).toBe(1);
    expect(img).toHaveAttribute('src', SIGNED);
    expect(img).toHaveAttribute('referrerpolicy', 'no-referrer');
    expect(img).toHaveAttribute('draggable', 'false');
    expect(img.getAttribute('alt')).toBe('تصویر مدرک');
    expect(screen.getByTestId('loc').textContent).not.toContain('SECRETSIG');
    expect(document.title).not.toContain('SECRETSIG');
    await u.click(screen.getByRole('button', { name: 'بستن مدرک' }));
    expect(screen.queryByRole('img')).not.toBeInTheDocument();
    expect(document.body.innerHTML).not.toContain('SECRETSIG');
    expect(JSON.stringify(client.getQueryCache().getAll().map((q) => [q.queryKey, q.state.data]))).not.toContain('SECRETSIG');
    expect(client.getQueryCache().getAll().some((q) => JSON.stringify(q.queryKey).includes('url'))).toBe(false);
    expect(JSON.stringify(client.getMutationCache().getAll().map((m) => m.state))).not.toContain('SECRETSIG');
    expect(JSON.stringify({ ...localStorage, ...sessionStorage })).not.toContain('SECRETSIG');
    expect(screen.getByTestId('loc').textContent).not.toContain('SECRETSIG');
  });

  it('a PDF opens only via a noopener link; no iframe/object/embed', async () => {
    const u = userEvent.setup();
    stubApi(base({ [BYUSER]: () => json(200, byUser({ documents: [doc({ mime: 'application/pdf' })] })) }));
    renderApp(PANEL);
    await u.click(await screen.findByRole('button', { name: 'مشاهدهٔ مدرک' }));
    const a = await screen.findByRole('link', { name: 'باز کردن PDF در زبانهٔ جدید' });
    expect(a).toHaveAttribute('target', '_blank');
    expect(a).toHaveAttribute('rel', 'noopener noreferrer');
    expect(screen.queryByRole('img')).not.toBeInTheDocument();
    expect(document.querySelector('iframe, object, embed')).toBeNull();
  });

  it('an image load failure shows «پیوند منقضی شده است»; retry requests a FRESH URL', async () => {
    const u = userEvent.setup();
    const { calls } = stubApi(
      base({ [URLK]: (_c, n) => json(200, { url: `https://files.example.test/obj/v${n}`, expiresAt: inMinutes(300_000) }) }),
    );
    renderApp(PANEL);
    await u.click(await screen.findByRole('button', { name: 'مشاهدهٔ مدرک' }));
    fireEvent.error(await screen.findByRole('img'));
    expect(await screen.findByText('پیوند منقضی شده است')).toBeInTheDocument();
    expect(screen.queryByRole('img')).not.toBeInTheDocument();
    await u.click(screen.getByRole('button', { name: 'تلاش مجدد' }));
    expect(await screen.findByRole('img')).toHaveAttribute('src', 'https://files.example.test/obj/v2');
    expect(urlCalls(calls)).toBe(2);
  });

  it('when expiresAt passes the image is hidden and a refresh is offered', async () => {
    const u = userEvent.setup();
    stubApi(base({ [URLK]: () => json(200, { url: SIGNED, expiresAt: inMinutes(300) }) }));
    renderApp(PANEL);
    await u.click(await screen.findByRole('button', { name: 'مشاهدهٔ مدرک' }));
    await screen.findByRole('img');
    expect(await screen.findByText('پیوند منقضی شده است', undefined, { timeout: 2000 })).toBeInTheDocument();
    expect(screen.queryByRole('img')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'تلاش مجدد' })).toBeInTheDocument();
  });

  it('a failed URL request shows a generic error without any URL and can be retried', async () => {
    const u = userEvent.setup();
    const { calls } = stubApi(
      base({
        [URLK]: (_c, n) => (n === 1 ? json(500, { code: 'X', message: 'x' }) : json(200, { url: SIGNED, expiresAt: inMinutes(300_000) })),
      }),
    );
    renderApp(PANEL);
    await u.click(await screen.findByRole('button', { name: 'مشاهدهٔ مدرک' }));
    expect(await screen.findByRole('alert')).not.toHaveTextContent('http');
    await u.click(screen.getByRole('button', { name: 'تلاش مجدد' }));
    expect(await screen.findByRole('img')).toBeInTheDocument();
    expect(urlCalls(calls)).toBe(2);
  });

  it('a signed-URL answer with a non-http scheme is rejected', async () => {
    const u = userEvent.setup();
    stubApi(base({ [URLK]: () => json(200, { url: 'javascript:alert(1)', expiresAt: inMinutes(300_000) }) }));
    renderApp(PANEL);
    await u.click(await screen.findByRole('button', { name: 'مشاهدهٔ مدرک' }));
    expect(await screen.findByRole('alert')).toBeInTheDocument();
    expect(screen.queryByRole('img')).not.toBeInTheDocument();
  });
});

describe('approve and reject', () => {
  it('reject is disabled without a 5+ char reason and posts {reason} once on a synchronous double submit', async () => {
    const u = userEvent.setup();
    const { calls, count } = stubApi(base({ [REJECT]: () => json(200, { id: 'd1', status: 'rejected' }) }));
    renderApp(PANEL);
    await u.click(await screen.findByRole('button', { name: 'رد مدرک' }));
    const dialog = await screen.findByRole('dialog');
    const submit = within(dialog).getByRole('button', { name: 'تأیید و ثبت' });
    expect(submit).toBeDisabled();
    await u.type(within(dialog).getByLabelText('دلیل (الزامی)'), 'کم');
    expect(submit).toBeDisabled();
    expect(within(dialog).getByText('دلیل باید دست‌کم ۵ نویسه باشد')).toBeInTheDocument();
    await u.type(within(dialog).getByLabelText('دلیل (الزامی)'), ' تصویر ناخوانا');
    expect(submit).toBeEnabled();
    const form = dialog.querySelector('form')!;
    fireEvent.submit(form);
    fireEvent.submit(form);
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(count(REJECT)).toBe(1);
    expect(JSON.parse(calls.find((c) => c.path.endsWith('/reject'))!.body!)).toEqual({ reason: 'کم تصویر ناخوانا' });
  });

  it('approve needs a confirm step, posts once, and refreshes the checklist', async () => {
    const u = userEvent.setup();
    const { count } = stubApi(base({ [APPROVE]: () => json(200, { id: 'd1', status: 'approved' }) }));
    renderApp(PANEL);
    await u.click(await screen.findByRole('button', { name: 'تأیید مدرک' }));
    expect(count(APPROVE)).toBe(0);
    const dialog = await screen.findByRole('dialog');
    const form = dialog.querySelector('form')!;
    fireEvent.submit(form);
    fireEvent.submit(form);
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(count(APPROVE)).toBe(1);
    await waitFor(() => expect(count(BYUSER)).toBeGreaterThanOrEqual(2));
  });

  it('approving invalidates the queue and the user checklist', async () => {
    const u = userEvent.setup();
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const { count } = stubApi(base({ [APPROVE]: () => json(200, { id: 'd1', status: 'approved' }) }));
    renderApp('/documents', client);
    await u.click(await screen.findByRole('link', { name: 'کارت ملی' }));
    await u.click(await screen.findByRole('button', { name: 'تأیید مدرک' }));
    await u.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'تأیید و ثبت' }));
    await waitFor(() => expect(count(BYUSER)).toBeGreaterThanOrEqual(2));
    const search = client.getQueryCache().findAll({ queryKey: ['documents', 'search'] });
    expect(search.length).toBeGreaterThan(0);
    expect(search.every((q) => q.state.isInvalidated)).toBe(true);
  });

  it('a 409 shows the server Persian message in the dialog and keeps it open', async () => {
    const u = userEvent.setup();
    stubApi(base({ [APPROVE]: () => json(409, { code: 'CONFLICT', message: 'این مدرک قبلاً بررسی شده است' }) }));
    renderApp(PANEL);
    await u.click(await screen.findByRole('button', { name: 'تأیید مدرک' }));
    await u.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'تأیید و ثبت' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('این مدرک قبلاً بررسی شده است');
    expect(screen.getByRole('dialog')).toBeInTheDocument();
  });

  it('actions are only offered for documents awaiting review', async () => {
    stubApi(base({ [BYUSER]: () => json(200, byUser({ documents: [doc({ status: 'approved' })] })) }));
    renderApp(PANEL);
    await screen.findByRole('button', { name: 'مشاهدهٔ مدرک' });
    expect(screen.queryByRole('button', { name: 'تأیید مدرک' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'رد مدرک' })).not.toBeInTheDocument();
  });
});
