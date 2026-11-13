import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { HEALTH, json, meAs, renderApp, stubApi, userOf, type Call, type Handler } from '@/test-utils';
import { ACCOUNT_STATUSES } from '@/api/schemas';
import { STATUS_ACTIONS, actionsFor, buildSearchBody, filtersFromParams, filtersToParams, reasonError, searchKey } from './model';

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const SEARCH = 'POST /api/admin/users/search';
const NID = '0013542419';
const row = (over: Record<string, unknown> = {}) => ({
  id: 'u1',
  fullName: 'سارا محمدی',
  role: 'trainer',
  status: 'pending_review',
  maskedNationalId: '001****419',
  mobile: '09121234567',
  province: 'تهران',
  city: 'ری',
  sport: 'کاراته',
  createdAt: '2026-03-21T12:00:00.000Z', // 1 Farvardin 1405
  ...over,
});
const page = (items = [row()], total = items.length) => ({ items, total, page: 1, pageSize: 20 });
const detail = (over: Record<string, unknown> = {}) => ({
  id: 'u1',
  role: 'trainer',
  status: 'approved',
  firstName: 'سارا',
  lastName: 'محمدی',
  nationalId: NID,
  mobile: '09121234567',
  birthDate: '1995-03-21T12:00:00.000Z',
  gender: 'female',
  province: { id: 'p1', name: 'تهران' },
  city: { id: 'c2', name: 'ری' },
  sport: { id: 's1', name: 'کاراته' },
  profile: { level: 'B', clubName: 'باشگاه آزادی', licenseExpiresAt: '2027-03-21T12:00:00.000Z', weird_key: '<b>x</b>' },
  documents: [
    { id: 'd1', type: 'national_card', status: 'approved' },
    { id: 'd2', type: 'coaching_certificate', status: 'rejected', rejectReason: 'تصویر ناخوانا' },
  ],
  statusHistory: [{ from: 'pending_review', to: 'approved', actorName: 'مدیر کل', reason: 'مدارک کامل', createdAt: '2026-03-22T12:00:00.000Z' }],
  createdAt: '2026-03-21T12:00:00.000Z',
  ...over,
});
const GEO = {
  'GET /api/geo/provinces': () =>
    json(200, [
      { id: 'p1', name: 'تهران' },
      { id: 'p2', name: 'فارس' },
    ]),
  'GET /api/geo/provinces/p1/cities': () =>
    json(200, [
      { id: 'c1', name: 'تهران‌شهر' },
      { id: 'c2', name: 'ری' },
    ]),
  'GET /api/geo/provinces/p2/cities': () => json(200, [{ id: 'c3', name: 'شیراز' }]),
  'GET /api/sports': () =>
    json(200, [
      { id: 's1', name: 'کاراته' },
      { id: 's2', name: 'جودو' },
    ]),
};
const listRoutes = (h: Handler = () => json(200, page())) => ({ ...HEALTH, ...meAs(userOf('super_admin')), ...GEO, [SEARCH]: h });

const bodies = (calls: Call[]) => calls.filter((c) => `${c.method} ${c.path}` === SEARCH).map((c) => JSON.parse(c.body ?? 'null'));
const last = (calls: Call[]) => bodies(calls).at(-1);

describe('model', () => {
  it('buildSearchBody omits empty filters and trims q', () => {
    expect(buildSearchBody({ provinceIds: [], cityIds: [], sportIds: [], page: 1 }, '  ')).toEqual({ page: 1, pageSize: 20 });
    expect(
      buildSearchBody({ role: 'trainer', status: 'approved', provinceIds: ['p1'], cityIds: ['c1'], sportIds: ['s1'], page: 3 }, ' علی '),
    ).toEqual({ role: 'trainer', status: 'approved', provinceIds: ['p1'], cityIds: ['c1'], sportIds: ['s1'], q: 'علی', page: 3, pageSize: 20 });
  });

  it('URL params carry only non-PII filters and ignore garbage / q', () => {
    const f = filtersFromParams(new URLSearchParams('role=nope&status=blocked&province=p1&province=p2&city=c1&q=secret&page=-2'));
    expect(f).toEqual({ role: undefined, status: 'blocked', provinceIds: ['p1', 'p2'], cityIds: ['c1'], sportIds: [], page: 1 });
    expect(filtersToParams({ ...f, page: 2 }).toString()).toBe('status=blocked&province=p1&province=p2&city=c1&page=2');
    expect(filtersFromParams(new URLSearchParams('city=c1')).cityIds).toEqual([]); // no province -> no city
  });

  it('the React Query key for a search never contains the search text', () => {
    const body = buildSearchBody({ provinceIds: [], cityIds: [], sportIds: [], page: 1 }, 'محرمانه-0013542419');
    const key = JSON.stringify(searchKey(body));
    expect(key).not.toContain('محرمانه');
    expect(key).not.toContain('0013542419');
    expect(searchKey(body)).not.toEqual(searchKey({ ...body, q: 'other' }));
  });

  it('STATUS_ACTIONS mirrors the server transition table (system-only transitions have no UI)', () => {
    const pairs = STATUS_ACTIONS.flatMap((a) => a.from.map((f) => `${f}>${a.to}`)).sort();
    expect(pairs).toEqual(
      [
        'pending_review>approved',
        'pending_review>rejected',
        'pending_review>suspended',
        'pending_review>blocked',
        'rejected>blocked',
        'approved>suspended',
        'approved>blocked',
        'suspended>approved',
        'suspended>blocked',
        'blocked>approved',
      ].sort(),
    );
    expect(actionsFor('unverified', 'super_admin')).toEqual([]);
    expect(STATUS_ACTIONS.filter((a) => a.reasonRequired).map((a) => a.key)).toEqual(['reject', 'suspend', 'block']);
    for (const s of ACCOUNT_STATUSES) expect(actionsFor(s, 'support')).toEqual([]);
  });

  it('unblock is offered to super_admin and users_admin only', () => {
    for (const r of ['super_admin', 'users_admin']) expect(actionsFor('blocked', r).map((a) => a.key)).toEqual(['unblock']);
    for (const r of ['support', 'finance_admin', 'content_admin', 'student']) expect(actionsFor('blocked', r)).toEqual([]);
    expect(actionsFor('suspended', 'users_admin').map((a) => a.key)).toEqual(['block', 'reactivate']);
  });

  it('reasonError enforces >= 5 chars after trim with Persian messages', () => {
    expect(reasonError('', true)).toBe('ثبت دلیل الزامی است');
    expect(reasonError('  abcd ', true)).toBe('دلیل باید دست‌کم ۵ نویسه باشد');
    expect(reasonError('abcde', true)).toBeNull();
    expect(reasonError('', false)).toBeNull();
  });
});

describe('users list', () => {
  it('first request is the exact POST body; masked ID, Persian digits, badge and Jalali date render', async () => {
    const { calls } = stubApi(listRoutes());
    renderApp('/users');
    expect(await screen.findByRole('link', { name: 'سارا محمدی' })).toHaveAttribute('href', '/users/u1');
    expect(bodies(calls)).toEqual([{ page: 1, pageSize: 20 }]);
    expect(screen.getByText('۰۰۱****۴۱۹')).toBeInTheDocument();
    expect(screen.queryByText(/۰۰۱۳۵۴۲۴۱۹/)).not.toBeInTheDocument();
    expect(screen.getByText('۰۹۱۲۱۲۳۴۵۶۷')).toBeInTheDocument();
    expect(within(screen.getByRole('table')).getByText('در انتظار بررسی')).toBeInTheDocument();
    expect(screen.getByText('۱۴۰۵/۰۱/۰۱')).toBeInTheDocument();
    for (const h of ['نام', 'نقش', 'وضعیت', 'کد ملی', 'موبایل', 'استان', 'شهر', 'رشته', 'تاریخ ثبت'])
      expect(screen.getByRole('columnheader', { name: h })).toBeInTheDocument();
    expect(screen.getByText(/۱ از ۱/)).toBeInTheDocument();
  });

  it('role, status, province and sport filters produce exact POST bodies and sync the non-PII URL query', async () => {
    const u = userEvent.setup();
    const { calls } = stubApi(listRoutes());
    renderApp('/users');
    await screen.findByRole('link', { name: 'سارا محمدی' });
    await u.selectOptions(screen.getByLabelText('نقش'), 'trainer');
    await u.selectOptions(screen.getByLabelText('وضعیت'), 'approved');
    await u.click(await screen.findByLabelText('تهران'));
    await u.click(screen.getByLabelText('فارس'));
    await u.click(screen.getByLabelText('کاراته'));
    await u.click(screen.getByLabelText('جودو'));
    await waitFor(() =>
      expect(last(calls)).toEqual({
        role: 'trainer',
        status: 'approved',
        provinceIds: ['p1', 'p2'],
        sportIds: ['s1', 's2'],
        page: 1,
        pageSize: 20,
      }),
    );
    expect(screen.getByTestId('loc')).toHaveTextContent('/users?role=trainer&status=approved&province=p1&province=p2&sport=s1&sport=s2');
  });

  it('filters are restored from the URL', async () => {
    const { calls } = stubApi(listRoutes());
    renderApp('/users?role=referee&province=p1&city=c2&sport=s2&page=3');
    await screen.findByRole('link', { name: 'سارا محمدی' });
    expect(bodies(calls)[0]).toEqual({ role: 'referee', provinceIds: ['p1'], cityIds: ['c2'], sportIds: ['s2'], page: 3, pageSize: 20 });
    expect(await screen.findByLabelText('ری')).toBeChecked();
  });

  it('city select is disabled until a province is chosen and drops cities of a removed province', async () => {
    const u = userEvent.setup();
    const { calls } = stubApi(listRoutes());
    renderApp('/users');
    await screen.findByRole('link', { name: 'سارا محمدی' });
    const cityGroup = screen.getByRole('group', { name: 'شهر' });
    expect(cityGroup).toBeDisabled();
    expect(screen.getByText('ابتدا یک استان انتخاب کنید')).toBeInTheDocument();

    await u.click(await screen.findByLabelText('تهران'));
    await u.click(screen.getByLabelText('فارس'));
    expect(cityGroup).toBeEnabled();
    await u.click(await within(cityGroup).findByLabelText('ری'));
    await u.click(await within(cityGroup).findByLabelText('شیراز'));
    await waitFor(() => expect(last(calls)).toMatchObject({ provinceIds: ['p1', 'p2'], cityIds: ['c2', 'c3'] }));

    await u.click(screen.getByLabelText('تهران')); // remove Tehran -> its city goes, Shiraz stays
    await waitFor(() => expect(last(calls)).toMatchObject({ provinceIds: ['p2'], cityIds: ['c3'] }));
    expect(screen.getByTestId('loc')).toHaveTextContent('/users?province=p2&city=c3');

    await u.click(screen.getByLabelText('فارس')); // no province left -> cities cleared and disabled
    await waitFor(() => expect(last(calls)).toEqual({ page: 1, pageSize: 20 }));
    expect(screen.getByRole('group', { name: 'شهر' })).toBeDisabled();
  });

  it('search text goes in the POST body, never in the URL; it is debounced by 300 ms', async () => {
    const { calls } = stubApi(listRoutes());
    renderApp('/users');
    await screen.findByRole('link', { name: 'سارا محمدی' });
    vi.useFakeTimers({ shouldAdvanceTime: false });
    const input = screen.getByLabelText('جستجو');
    fireEvent.change(input, { target: { value: 'سا' } });
    await act(async () => void vi.advanceTimersByTime(200));
    fireEvent.change(input, { target: { value: 'سارا' } });
    await act(async () => void vi.advanceTimersByTime(299));
    expect(bodies(calls)).toHaveLength(1); // nothing yet
    await act(async () => void vi.advanceTimersByTime(1));
    expect(bodies(calls)).toHaveLength(2);
    expect(last(calls)).toEqual({ q: 'سارا', page: 1, pageSize: 20 });
    vi.useRealTimers();

    expect(screen.getByTestId('loc').textContent).toBe('/users');
    for (const c of calls) expect(decodeURIComponent(c.path)).not.toContain('سارا');
    for (const [arg] of vi.mocked(fetch).mock.calls) {
      const url = String(arg instanceof Request ? arg.url : arg);
      expect(decodeURIComponent(url)).not.toContain('سارا');
    }
    expect(document.title).not.toContain('سارا');
  });

  it('pagination uses Persian digits and the page lands in the URL and the body', async () => {
    const u = userEvent.setup();
    const { calls } = stubApi(listRoutes(() => json(200, { items: [row()], total: 45, page: 1, pageSize: 20 })));
    renderApp('/users');
    expect(await screen.findByText(/۱ از ۳/)).toBeInTheDocument();
    await u.click(screen.getByRole('button', { name: 'بعدی' }));
    await waitFor(() => expect(last(calls)).toEqual({ page: 2, pageSize: 20 }));
    expect(screen.getByTestId('loc')).toHaveTextContent('/users?page=2');
  });

  it('row link navigates to the detail page', async () => {
    const u = userEvent.setup();
    stubApi({ ...listRoutes(), 'GET /api/admin/users/u1': () => json(200, detail()) });
    renderApp('/users');
    await u.click(await screen.findByRole('link', { name: 'سارا محمدی' }));
    expect(await screen.findByRole('heading', { name: 'سارا محمدی' })).toBeInTheDocument();
    expect(screen.getByTestId('loc')).toHaveTextContent(/^\/users\/u1$/);
  });

  it('loading shows skeleton rows', async () => {
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    stubApi(listRoutes(async () => (await gate, json(200, page()))));
    renderApp('/users');
    expect(await screen.findAllByTestId('skeleton-row')).toHaveLength(5);
    release();
    expect(await screen.findByRole('link', { name: 'سارا محمدی' })).toBeInTheDocument();
  });

  it('empty result shows EmptyState whose action clears filters (and the search box)', async () => {
    const u = userEvent.setup();
    const { calls } = stubApi(listRoutes((c) => json(200, JSON.parse(c.body!).role ? page([]) : page())));
    renderApp('/users');
    await screen.findByRole('link', { name: 'سارا محمدی' });
    await u.selectOptions(screen.getByLabelText('نقش'), 'referee');
    expect(await screen.findByText('کاربری یافت نشد')).toBeInTheDocument();
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
    await u.click(screen.getByRole('button', { name: 'پاک کردن فیلترها' }));
    expect(await screen.findByRole('link', { name: 'سارا محمدی' })).toBeInTheDocument();
    expect(last(calls)).toEqual({ page: 1, pageSize: 20 });
    expect(screen.getByTestId('loc').textContent).toBe('/users');
  });

  it('error shows ErrorState and retry refetches', async () => {
    const u = userEvent.setup();
    const { count } = stubApi(listRoutes((_c, n) => (n === 1 ? json(500, { code: 'X', message: 'boom' }) : json(200, page()))));
    renderApp('/users');
    await u.click(await screen.findByRole('button', { name: 'تلاش دوباره' }));
    expect(await screen.findByRole('link', { name: 'سارا محمدی' })).toBeInTheDocument();
    expect(count(SEARCH)).toBe(2);
  });

  it.each([
    ['unknown status', { items: [row({ status: 'weird' })], total: 1, page: 1, pageSize: 20 }],
    ['missing field', { items: [{ id: 'u1' }], total: 1, page: 1, pageSize: 20 }],
    ['bare array', [row()]],
    ['negative total', { items: [], total: -1, page: 1, pageSize: 20 }],
  ])('schema mismatch (%s) is an error state, never data', async (_n, body) => {
    stubApi(listRoutes(() => json(200, body)));
    renderApp('/users');
    expect(await screen.findByRole('button', { name: 'تلاش دوباره' })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'سارا محمدی' })).not.toBeInTheDocument();
  });

  it('non users-admin roles see Forbidden and no search is sent', async () => {
    const { count } = stubApi({ ...HEALTH, ...meAs(userOf('support')), ...GEO, [SEARCH]: () => json(200, page()) });
    renderApp('/users');
    expect(await screen.findByText('دسترسی ندارید')).toBeInTheDocument();
    expect(count(SEARCH)).toBe(0);
  });
});

describe('user detail', () => {
  const stubDetail = (extra: Record<string, Handler> = {}, d = detail(), role = 'super_admin') =>
    stubApi({ ...HEALTH, ...meAs(userOf(role)), 'GET /api/admin/users/u1': () => json(200, d), ...extra });

  it('shows the FULL national ID, Jalali dates, documents, history and labelled profile fields', async () => {
    stubDetail();
    renderApp('/users/u1');
    expect(await screen.findByText('۰۰۱۳۵۴۲۴۱۹')).toBeInTheDocument();
    expect(screen.getByText('۱۳۷۴/۰۱/۰۱')).toBeInTheDocument(); // birth 1995-03-21
    expect(screen.getByText('کارت ملی')).toBeInTheDocument();
    expect(screen.getByText('دلیل رد: تصویر ناخوانا')).toBeInTheDocument();
    expect(screen.getByText('توسط: مدیر کل')).toBeInTheDocument();
    expect(screen.getByText('دلیل: مدارک کامل')).toBeInTheDocument();
    expect(screen.getByText('سطح')).toBeInTheDocument();
    expect(screen.getByText('نام باشگاه')).toBeInTheDocument();
    expect(screen.getByText('تاریخ انقضای پروانه')).toBeInTheDocument();
    expect(screen.getByText('۱۴۰۶/۰۱/۰۱')).toBeInTheDocument();
    // unknown profile keys are shown as inert text
    expect(screen.getByText('weird_key')).toBeInTheDocument();
    expect(screen.getByText('<b>x</b>')).toBeInTheDocument();
    expect(document.querySelector('b')).toBeNull();
    expect(document.title).not.toContain('سارا');
    expect(screen.getByTestId('loc').textContent).not.toContain(NID);
  });

  it('offers exactly the allowed actions for the current status', async () => {
    stubDetail({}, detail({ status: 'approved' }));
    renderApp('/users/u1');
    await screen.findByText('۰۰۱۳۵۴۲۴۱۹');
    const ops = within(screen.getByRole('heading', { name: 'عملیات' }).closest('[data-slot="card"]') as HTMLElement);
    expect(ops.getAllByRole('button').map((b) => b.textContent)).toEqual(['تعلیق', 'مسدودسازی']);
  });

  it.each(['super_admin', 'users_admin'])('%s sees unblock on a blocked user', async (role) => {
    stubDetail({}, detail({ status: 'blocked' }), role);
    renderApp('/users/u1');
    expect(await screen.findByRole('button', { name: 'رفع مسدودیت' })).toBeInTheDocument();
  });

  it('a pending_review user can be approved, rejected, suspended or blocked', async () => {
    stubDetail({}, detail({ status: 'pending_review' }));
    renderApp('/users/u1');
    for (const n of ['تأیید حساب', 'رد حساب', 'تعلیق', 'مسدودسازی']) expect(await screen.findByRole('button', { name: n })).toBeInTheDocument();
  });

  it('dialog: submit disabled until a >= 5 char reason; posts {to, reason} ONCE on double click; refreshes the detail', async () => {
    const u = userEvent.setup();
    let status = 'approved';
    const { calls, count } = stubApi({
      ...HEALTH,
      ...meAs(userOf('users_admin')),
      'GET /api/admin/users/u1': () => json(200, detail({ status })),
      'POST /api/admin/users/u1/status': async () => {
        await new Promise((r) => setTimeout(r, 30));
        status = 'suspended';
        return json(200, detail({ status }));
      },
    });
    renderApp('/users/u1');
    const trigger = await screen.findByRole('button', { name: 'تعلیق' });
    await u.click(trigger);
    const dialog = await screen.findByRole('dialog', { name: 'تعلیق' });
    const submit = within(dialog).getByRole('button', { name: 'تأیید و ثبت' });
    expect(submit).toBeDisabled();
    expect(within(dialog).getByText('ثبت دلیل الزامی است')).toBeInTheDocument();
    await u.type(within(dialog).getByLabelText('دلیل (الزامی)'), 'abc');
    expect(submit).toBeDisabled();
    expect(within(dialog).getByText('دلیل باید دست‌کم ۵ نویسه باشد')).toBeInTheDocument();
    await u.type(within(dialog).getByLabelText('دلیل (الزامی)'), 'defg');
    expect(submit).toBeEnabled();
    await u.dblClick(submit);

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    const posts = calls.filter((c) => c.method === 'POST' && c.path === '/api/admin/users/u1/status');
    expect(posts).toHaveLength(1);
    expect(JSON.parse(posts[0].body!)).toEqual({ to: 'suspended', reason: 'abcdefg' });
    await waitFor(() => expect(count('GET /api/admin/users/u1')).toBeGreaterThanOrEqual(2));
    expect(await screen.findByText('معلق')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'فعال‌سازی مجدد' })).toBeInTheDocument();
  });

  it('dialog: server error message is shown, the dialog stays open and nothing is refreshed', async () => {
    const u = userEvent.setup();
    const { count } = stubDetail({
      'POST /api/admin/users/u1/status': () => json(409, { code: 'INVALID_STATUS_TRANSITION', message: 'این تغییر وضعیت مجاز نیست' }),
    });
    renderApp('/users/u1');
    await u.click(await screen.findByRole('button', { name: 'مسدودسازی' }));
    const dialog = await screen.findByRole('dialog');
    await u.type(within(dialog).getByLabelText('دلیل (الزامی)'), 'تخلف جدی');
    await u.click(within(dialog).getByRole('button', { name: 'تأیید و ثبت' }));
    expect(await within(dialog).findByRole('alert')).toHaveTextContent('این تغییر وضعیت مجاز نیست');
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(count('GET /api/admin/users/u1')).toBe(1);
  });

  it('optional-reason actions post without a reason; Escape closes and restores focus to the opener', async () => {
    const u = userEvent.setup();
    const { calls } = stubDetail(
      { 'POST /api/admin/users/u1/status': () => json(200, detail({ status: 'approved' })) },
      detail({ status: 'suspended' }),
    );
    renderApp('/users/u1');
    const opener = await screen.findByRole('button', { name: 'فعال‌سازی مجدد' });
    await u.click(opener);
    await screen.findByRole('dialog');
    await u.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(opener).toHaveFocus();

    await u.click(opener);
    await u.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'تأیید و ثبت' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    const post = calls.find((c) => c.method === 'POST')!;
    expect(JSON.parse(post.body!)).toEqual({ to: 'approved' });
  });

  it('a malformed detail answer is an error state, not data', async () => {
    stubDetail({}, { ...detail(), nationalId: undefined } as never);
    renderApp('/users/u1');
    expect(await screen.findByRole('button', { name: 'تلاش دوباره' })).toBeInTheDocument();
    expect(screen.queryByText('سارا')).not.toBeInTheDocument();
  });

  it('404 shows a not-found state', async () => {
    stubApi({ ...HEALTH, ...meAs(userOf('super_admin')), 'GET /api/admin/users/u1': () => json(404, { code: 'NOT_FOUND', message: 'کاربر یافت نشد' }) });
    renderApp('/users/u1');
    expect(await screen.findByText('کاربر یافت نشد')).toBeInTheDocument();
  });

  it('non users-admin roles see Forbidden and no detail request is made', async () => {
    const { count } = stubApi({ ...HEALTH, ...meAs(userOf('finance_admin')), 'GET /api/admin/users/u1': () => json(200, detail()) });
    renderApp('/users/u1');
    expect(await screen.findByText('دسترسی ندارید')).toBeInTheDocument();
    expect(count('GET /api/admin/users/u1')).toBe(0);
  });
});

describe('RTL hygiene', () => {
  const PHYSICAL = /(?<![\w-])(ml-|mr-|pl-|pr-|left-|right-|text-left|text-right|rounded-l(?![a-z])|rounded-r(?![a-z])|border-l(?![a-z])|border-r(?![a-z]))/;
  it.each([
    'features/users/UsersPage.tsx',
    'features/users/UserDetailPage.tsx',
    'features/users/StatusDialog.tsx',
    'features/users/filters.tsx',
    'components/ui/dialog.tsx',
    'components/ui/textarea.tsx',
  ])('%s uses logical utilities only', (f) => {
    expect(readFileSync(join(import.meta.dirname, '../..', f), 'utf8')).not.toMatch(PHYSICAL);
  });
});
