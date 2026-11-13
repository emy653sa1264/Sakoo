import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { HEALTH, json, meAs, renderApp, stubApi, userOf, type Call, type Handler } from '@/test-utils';

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const SEARCH = 'POST /api/admin/users/search';
const NID = '0013542419';
const row = {
  id: 'u1',
  fullName: 'سارا محمدی',
  role: 'trainer',
  status: 'pending_review',
  maskedNationalId: '001****419',
  mobile: '09121234567',
  province: 'تهران',
  city: 'ری',
  sport: 'کاراته',
  createdAt: '2026-03-21T12:00:00.000Z',
};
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
  profile: {},
  documents: [],
  statusHistory: [],
  createdAt: '2026-03-21T12:00:00.000Z',
  ...over,
});
const GEO = {
  'GET /api/geo/provinces': () => json(200, [{ id: 'p1', name: 'تهران' }, { id: 'p2', name: 'فارس' }]),
  'GET /api/geo/provinces/p1/cities': () => json(200, [{ id: 'c1', name: 'تهران‌شهر' }, { id: 'c2', name: 'ری' }]),
  'GET /api/geo/provinces/p2/cities': () => json(200, [{ id: 'c3', name: 'شیراز' }]),
  'GET /api/sports': () => json(200, [{ id: 's1', name: 'کاراته' }]),
};
const listRoutes = () => ({
  ...HEALTH,
  ...meAs(userOf('super_admin')),
  ...GEO,
  [SEARCH]: () => json(200, { items: [row], total: 1, page: 1, pageSize: 20 }),
});
const bodies = (calls: Call[]) => calls.filter((c) => `${c.method} ${c.path}` === SEARCH).map((c) => JSON.parse(c.body ?? 'null'));
const last = (calls: Call[]) => bodies(calls).at(-1);
const stubDetail = (extra: Record<string, Handler> = {}, d: unknown = detail(), role = 'super_admin') =>
  stubApi({ ...HEALTH, ...meAs(userOf(role)), 'GET /api/admin/users/u1': () => json(200, d), ...extra });

describe('nullish optional fields', () => {
  it('null actor / statusReason / rejectReason / lastLoginAt still render; null actor shows «سامانه»', async () => {
    stubDetail(
      {},
      detail({
        statusReason: null,
        lastLoginAt: null,
        documents: [{ id: 'd2', type: 'national_card', status: 'rejected', rejectReason: null }],
        statusHistory: [{ from: 'pending_review', to: 'approved', actorName: null, reason: null, createdAt: '2026-03-22T12:00:00.000Z' }],
      }),
    );
    renderApp('/users/u1');
    expect(await screen.findByText('توسط: سامانه')).toBeInTheDocument();
    expect(screen.queryByText(/دلیل رد/)).not.toBeInTheDocument();
    expect(screen.queryByText('آخرین ورود')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'تلاش دوباره' })).not.toBeInTheDocument();
  });

  it('a truly malformed shape still errors', async () => {
    stubDetail({}, detail({ statusHistory: [{ from: 'x', to: 'approved', actorName: null, createdAt: '2026-03-22T12:00:00.000Z' }] }));
    renderApp('/users/u1');
    expect(await screen.findByRole('button', { name: 'تلاش دوباره' })).toBeInTheDocument();
  });
});

describe('detail page details', () => {
  it('copy button copies the LATIN national ID and mobile and announces it', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
    stubDetail();
    renderApp('/users/u1');
    fireEvent.click(await screen.findByRole('button', { name: 'کپی کد ملی' }));
    expect(writeText).toHaveBeenCalledWith(NID);
    expect(await screen.findByText('کپی شد')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'کپی موبایل' }));
    expect(writeText).toHaveBeenLastCalledWith('09121234567');
  });

  it('unblock requires a reason of at least 5 characters', async () => {
    const u = userEvent.setup();
    stubDetail({}, detail({ status: 'blocked' }));
    renderApp('/users/u1');
    await u.click(await screen.findByRole('button', { name: 'رفع مسدودیت' }));
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByRole('button', { name: 'تأیید و ثبت' })).toBeDisabled();
    expect(within(dialog).getByLabelText('دلیل (الزامی)')).toBeInTheDocument();
  });

  it('403 on the detail request shows Forbidden (no retry)', async () => {
    stubApi({ ...HEALTH, ...meAs(userOf('super_admin')), 'GET /api/admin/users/u1': () => json(403, { code: 'FORBIDDEN_ROLE', message: 'x' }) });
    renderApp('/users/u1');
    expect(await screen.findByText('دسترسی ندارید')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'تلاش دوباره' })).not.toBeInTheDocument();
  });
});

describe('status dialog', () => {
  it('focus: Cancel restores the opener; success moves focus to the page heading', async () => {
    const u = userEvent.setup();
    stubDetail({ 'POST /api/admin/users/u1/status': () => json(200, detail({ status: 'suspended' })) });
    renderApp('/users/u1');
    const opener = await screen.findByRole('button', { name: 'تعلیق' });
    await u.click(opener);
    await u.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'انصراف' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(opener).toHaveFocus();

    await u.click(opener);
    const dialog = await screen.findByRole('dialog');
    await u.type(within(dialog).getByLabelText('دلیل (الزامی)'), 'دلیل کافی');
    await u.click(within(dialog).getByRole('button', { name: 'تأیید و ثبت' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    await waitFor(() => expect(screen.getByRole('heading', { name: 'سارا محمدی' })).toHaveFocus());
  });

  it('403 on the status POST shows a Persian forbidden message in the dialog', async () => {
    const u = userEvent.setup();
    stubDetail({ 'POST /api/admin/users/u1/status': () => json(403, { code: 'FORBIDDEN_ROLE', message: 'forbidden' }) });
    renderApp('/users/u1');
    await u.click(await screen.findByRole('button', { name: 'تعلیق' }));
    const dialog = await screen.findByRole('dialog');
    await u.type(within(dialog).getByLabelText('دلیل (الزامی)'), 'دلیل کافی');
    await u.click(within(dialog).getByRole('button', { name: 'تأیید و ثبت' }));
    expect(await within(dialog).findByRole('alert')).toHaveTextContent('شما مجوز انجام این عملیات را ندارید');
  });

  it('two synchronous submits post exactly once (the busy ref stops it)', async () => {
    const u = userEvent.setup();
    const { calls } = stubDetail({
      'POST /api/admin/users/u1/status': async () => {
        await new Promise((r) => setTimeout(r, 30));
        return json(200, detail({ status: 'suspended' }));
      },
    });
    renderApp('/users/u1');
    await u.click(await screen.findByRole('button', { name: 'تعلیق' }));
    const dialog = await screen.findByRole('dialog');
    await u.type(within(dialog).getByLabelText('دلیل (الزامی)'), 'دلیل کافی');
    const form = dialog.querySelector('form')!;
    fireEvent.submit(form);
    fireEvent.submit(form);
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(calls.filter((c) => c.method === 'POST')).toHaveLength(1);
  });
});

describe('list filters', () => {
  it('city filter: text filter, selected summary and removable chips', async () => {
    const u = userEvent.setup();
    const { calls } = stubApi(listRoutes());
    renderApp('/users?province=p1');
    const group = await screen.findByRole('group', { name: 'شهر' });
    await within(group).findByLabelText('ری');
    await u.type(within(group).getByLabelText('جست‌وجوی شهر'), 'ری');
    expect(within(group).queryByLabelText('تهران‌شهر')).not.toBeInTheDocument();
    await u.click(within(group).getByLabelText('ری'));
    expect(within(group).getByText('۱ شهر انتخاب شده')).toHaveAttribute('aria-live', 'polite');
    await waitFor(() => expect(last(calls)).toMatchObject({ cityIds: ['c2'] }));
    await u.click(within(group).getByRole('button', { name: 'حذف ری' }));
    await waitFor(() => expect(last(calls)).not.toHaveProperty('cityIds'));
    expect(within(group).getByLabelText('ری')).not.toBeChecked();
    expect(within(group).queryByRole('button', { name: 'حذف ری' })).not.toBeInTheDocument();
  });

  it('a URL city that belongs to no selected province is pruned once cities are loaded', async () => {
    stubApi(listRoutes());
    renderApp('/users?province=p1&city=c3');
    await waitFor(() => expect(screen.getByTestId('loc').textContent).toBe('/users?province=p1'));
  });

  it('a search text change on page 3 sends exactly ONE request, already on page 1', async () => {
    const { calls } = stubApi(listRoutes());
    renderApp('/users?page=3');
    await screen.findByRole('link', { name: 'سارا محمدی' });
    expect(bodies(calls)).toHaveLength(1);
    vi.useFakeTimers({ shouldAdvanceTime: false });
    fireEvent.change(screen.getByLabelText('جستجو'), { target: { value: 'سارا' } });
    await act(async () => void vi.advanceTimersByTime(300));
    vi.useRealTimers();
    await waitFor(() => expect(screen.getByTestId('loc').textContent).toBe('/users'));
    await new Promise((r) => setTimeout(r, 50));
    expect(bodies(calls).slice(1)).toEqual([{ q: 'سارا', page: 1, pageSize: 20 }]);
  });
});

describe('Task 19 review carry-overs', () => {
  it('actorLabel: «سامانه» unless a null actor is a user-initiated resubmission', async () => {
    const { actorLabel } = await import('./model');
    expect(actorLabel({ actorName: 'علی', from: 'pending_review', to: 'approved' })).toBe('علی');
    expect(actorLabel({ actorName: null, from: 'pending_review', to: 'approved' })).toBe('سامانه');
    expect(actorLabel({ actorName: undefined, from: 'approved', to: 'suspended' })).toBe('سامانه');
    expect(actorLabel({ actorName: null, from: 'rejected', to: 'pending_review' })).toBe('کاربر');
    expect(actorLabel({ actorName: undefined, from: 'unverified', to: 'pending_review' })).toBe('کاربر');
  });

  it('normalizeFa unifies Arabic letters and strips ZWNJ and diacritics', async () => {
    const { normalizeFa } = await import('./model');
    expect(normalizeFa('كرمان')).toBe(normalizeFa('کرمان'));
    expect(normalizeFa('علي')).toBe('علی');
    expect(normalizeFa('تهران\u200cشهر')).toBe('تهرانشهر');
    expect(normalizeFa('شِیراز')).toBe('شیراز');
  });

  it('city text filter matches across ZWNJ', async () => {
    const u = userEvent.setup();
    stubApi(listRoutes());
    renderApp('/users?province=p1');
    const group = await screen.findByRole('group', { name: 'شهر' });
    await within(group).findByLabelText('ری');
    await u.type(within(group).getByLabelText('جست‌وجوی شهر'), 'تهرانشهر');
    expect(within(group).getByLabelText('تهران\u200cشهر')).toBeInTheDocument();
    expect(within(group).queryByLabelText('ری')).not.toBeInTheDocument();
  });

  it('removing a city chip moves focus to the city filter input', async () => {
    const u = userEvent.setup();
    stubApi(listRoutes());
    renderApp('/users?province=p1&city=c2');
    const group = await screen.findByRole('group', { name: 'شهر' });
    await u.click(await within(group).findByRole('button', { name: 'حذف ری' }));
    expect(within(group).getByLabelText('جست‌وجوی شهر')).toHaveFocus();
  });

  it('URL cityIds are pruned when the cities fetch failed, and a retry is offered', async () => {
    const u = userEvent.setup();
    let fail = true;
    stubApi({
      ...listRoutes(),
      'GET /api/geo/provinces/p1/cities': () =>
        fail ? json(500, { code: 'X', message: 'x' }) : json(200, [{ id: 'c2', name: 'ری' }]),
    });
    renderApp('/users?province=p1&city=c2');
    await waitFor(() => expect(screen.getByTestId('loc').textContent).toBe('/users?province=p1'));
    fail = false;
    await u.click(await screen.findByRole('button', { name: 'تلاش مجدد بارگذاری فهرست‌ها' }));
    const group = await screen.findByRole('group', { name: 'شهر' });
    expect(await within(group).findByLabelText('ری')).toBeInTheDocument();
  });

  describe('copy button', () => {
    afterEach(() => {
      Reflect.deleteProperty(document, 'execCommand');
    });
    it('fallback textarea is off-screen and aria-hidden, and focus returns to the copy button', async () => {
      Object.defineProperty(navigator, 'clipboard', { value: undefined, configurable: true });
      let seen: { position: string; opacity: string; hidden: string | null } | null = null;
      Object.defineProperty(document, 'execCommand', {
        configurable: true,
        value: () => {
          const ta = document.querySelector('textarea');
          seen = ta ? { position: ta.style.position, opacity: ta.style.opacity, hidden: ta.getAttribute('aria-hidden') } : null;
          return true;
        },
      });
      stubDetail();
      renderApp('/users/u1');
      const btn = await screen.findByRole('button', { name: 'کپی کد ملی' });
      fireEvent.click(btn);
      expect(await screen.findByText('کپی شد')).toBeInTheDocument();
      expect(seen).toEqual({ position: 'fixed', opacity: '0', hidden: 'true' });
      expect(btn).toHaveFocus();
      expect(document.querySelector('textarea')).toBeNull();
    });
    it('a repeated successful copy re-announces (live-region text changes)', async () => {
      Object.defineProperty(navigator, 'clipboard', { value: { writeText: vi.fn().mockResolvedValue(undefined) }, configurable: true });
      stubDetail();
      renderApp('/users/u1');
      const btn = await screen.findByRole('button', { name: 'کپی کد ملی' });
      fireEvent.click(btn);
      const status = (await screen.findByText('کپی شد')).closest('[role="status"]')!;
      const first = status.textContent;
      fireEvent.click(btn);
      await waitFor(() => expect(status.textContent).not.toBe(first));
      expect(status.textContent).toContain('کپی شد');
    });
  });
});
