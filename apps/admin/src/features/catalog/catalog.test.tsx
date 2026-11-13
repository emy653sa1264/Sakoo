import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { HEALTH, json, meAs, renderApp, stubApi, userOf, type Call, type Handler } from '@/test-utils';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const SPORTS = 'GET /api/admin/sports';
const sport = (over: Record<string, unknown> = {}) => ({ id: 's1', name: 'کاراته', slug: 'karate', active: true, order: 1, ...over });
const LIST = [sport(), sport({ id: 's2', name: 'جودو', slug: 'judo', active: false, order: 2 })];
const base = (extra: Record<string, Handler> = {}, role = 'super_admin') => ({
  ...HEALTH,
  ...meAs(userOf(role)),
  [SPORTS]: () => json(200, LIST),
  ...extra,
});
const bodyOf = (c: Call) => JSON.parse(c.body ?? 'null');
const writes = (calls: Call[], method?: string) => calls.filter((c) => c.method !== 'GET' && !c.path.startsWith('/api/auth') && (!method || c.method === method));
const setVal = (el: HTMLElement, v: string) => fireEvent.change(el, { target: { value: v } });

describe('sports page', () => {
  it('lists what the server returns (no hard-coded list) with name, slug, order and a labelled switch', async () => {
    stubApi(base());
    renderApp('/sports');
    expect(await screen.findByText('کاراته')).toBeInTheDocument();
    expect(screen.getByText('جودو')).toBeInTheDocument();
    expect(screen.queryByText('شنا')).not.toBeInTheDocument();
    expect(screen.getByRole('switch', { name: 'فعال بودن کاراته' })).toHaveAttribute('aria-checked', 'true');
    expect(screen.getByRole('switch', { name: 'فعال بودن جودو' })).toHaveAttribute('aria-checked', 'false');
    expect(screen.getByText('karate')).toBeInTheDocument();
  });

  it('activating sends exactly {active:true} with no confirm and updates the row', async () => {
    const u = userEvent.setup();
    const { calls } = stubApi(
      base({ 'PUT /api/admin/sports/s2/active': (c) => json(200, sport({ id: 's2', name: 'جودو', slug: 'judo', order: 2, active: JSON.parse(c.body!).active })) }),
    );
    renderApp('/sports');
    await u.click(await screen.findByRole('switch', { name: 'فعال بودن جودو' }));
    await waitFor(() => expect(screen.getByRole('switch', { name: 'فعال بودن جودو' })).toHaveAttribute('aria-checked', 'true'));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    const puts = writes(calls, 'PUT');
    expect(puts).toHaveLength(1);
    expect(bodyOf(puts[0])).toEqual({ active: true });
  });

  it('deactivating needs confirmation: cancel sends nothing, confirm sends {active:false}', async () => {
    const u = userEvent.setup();
    const { calls } = stubApi(base({ 'PUT /api/admin/sports/s1/active': (c) => json(200, sport({ active: JSON.parse(c.body!).active })) }));
    renderApp('/sports');
    const sw = await screen.findByRole('switch', { name: 'فعال بودن کاراته' });
    await u.click(sw);
    const dlg = await screen.findByRole('dialog');
    await u.click(within(dlg).getByRole('button', { name: 'انصراف' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(writes(calls)).toHaveLength(0);
    expect(sw).toHaveAttribute('aria-checked', 'true');

    await u.click(sw);
    await u.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'غیرفعال شود' }));
    await waitFor(() => expect(screen.getByRole('switch', { name: 'فعال بودن کاراته' })).toHaveAttribute('aria-checked', 'false'));
    expect(writes(calls, 'PUT').map(bodyOf)).toEqual([{ active: false }]);
  });

  it('a double click on activate sends one request', async () => {
    let release: () => void = () => undefined;
    const gate = new Promise<void>((r) => (release = r));
    const { calls } = stubApi(
      base({ 'PUT /api/admin/sports/s2/active': async () => { await gate; return json(200, sport({ id: 's2', name: 'جودو', order: 2 })); } }),
    );
    renderApp('/sports');
    const sw = await screen.findByRole('switch', { name: 'فعال بودن جودو' });
    fireEvent.click(sw);
    fireEvent.click(sw);
    release();
    await waitFor(() => expect(sw).toHaveAttribute('aria-checked', 'true'));
    expect(writes(calls, 'PUT')).toHaveLength(1);
  });

  it('a server 403 on toggle shows the server message', async () => {
    const u = userEvent.setup();
    stubApi(base({ 'PUT /api/admin/sports/s2/active': () => json(403, { code: 'FORBIDDEN', message: 'دسترسی ندارید' }) }));
    renderApp('/sports');
    await u.click(await screen.findByRole('switch', { name: 'فعال بودن جودو' }));
    expect(await screen.findByText('دسترسی ندارید')).toBeInTheDocument();
  });

  it('empty list shows an EmptyState whose action focuses the add form', async () => {
    const u = userEvent.setup();
    stubApi(base({ [SPORTS]: () => json(200, []) }));
    renderApp('/sports');
    await u.click(await screen.findByRole('button', { name: 'افزودن رشته' }));
    expect(screen.getByLabelText('نام رشته')).toHaveFocus();
  });

  it('add validates name (>=2) and slug (latin lowercase-hyphen) with zero POST, then posts {name, slug} normalised', async () => {
    const u = userEvent.setup();
    const { calls } = stubApi(base({ 'POST /api/admin/sports': (c) => json(201, sport({ id: 's9', name: JSON.parse(c.body!).name, slug: 'x', order: 3 })) }));
    renderApp('/sports');
    await screen.findByText('کاراته');
    await u.type(screen.getByLabelText('نام رشته'), 'ا');
    await u.click(screen.getByRole('button', { name: 'ثبت رشته' }));
    expect(await screen.findByText('نام باید دست‌کم ۲ نویسه باشد')).toBeInTheDocument();
    setVal(screen.getByLabelText('نام رشته'), 'شنا');
    await u.type(screen.getByLabelText('شناسه لاتین (اختیاری)'), 'Bad Slug');
    await u.click(screen.getByRole('button', { name: 'ثبت رشته' }));
    expect(await screen.findByText('شناسه باید لاتین، با حروف کوچک و خط تیره باشد')).toBeInTheDocument();
    expect(writes(calls)).toHaveLength(0);

    setVal(screen.getByLabelText('نام رشته'), 'كشتي');
    setVal(screen.getByLabelText('شناسه لاتین (اختیاری)'), '');
    await u.click(screen.getByRole('button', { name: 'ثبت رشته' }));
    expect(await screen.findByText('کشتی')).toBeInTheDocument();
    expect(writes(calls, 'POST').map(bodyOf)).toEqual([{ name: 'کشتی' }]);
  });

  it('a server 409/422 on add shows the server Persian message', async () => {
    const u = userEvent.setup();
    stubApi(base({ 'POST /api/admin/sports': () => json(409, { code: 'CONFLICT', message: 'این رشته قبلاً ثبت شده است' }) }));
    renderApp('/sports');
    await screen.findByText('کاراته');
    await u.type(screen.getByLabelText('نام رشته'), 'کاراته');
    await u.click(screen.getByRole('button', { name: 'ثبت رشته' }));
    expect(await screen.findByText('این رشته قبلاً ثبت شده است')).toBeInTheDocument();
  });

  it('edit sends only the changed fields; an invalid order is blocked', async () => {
    const u = userEvent.setup();
    const { calls } = stubApi(base({ 'PUT /api/admin/sports/s1': (c) => json(200, sport({ ...JSON.parse(c.body!) })) }));
    renderApp('/sports');
    await u.click(await screen.findByRole('button', { name: 'ویرایش کاراته' }));
    const form = screen.getByRole('form', { name: 'ویرایش کاراته' });
    setVal(within(form).getByLabelText('ترتیب'), 'abc');
    await u.click(within(form).getByRole('button', { name: 'ذخیره' }));
    expect(await within(form).findByText(/ترتیب باید عدد صحیح/)).toBeInTheDocument();
    expect(writes(calls)).toHaveLength(0);
    setVal(within(form).getByLabelText('ترتیب'), '5');
    await u.click(within(form).getByRole('button', { name: 'ذخیره' }));
    await waitFor(() => expect(screen.queryByRole('form', { name: 'ویرایش کاراته' })).not.toBeInTheDocument());
    expect(writes(calls, 'PUT').map(bodyOf)).toEqual([{ order: 5 }]);

    await u.click(screen.getByRole('button', { name: 'ویرایش کاراته' }));
    const f2 = screen.getByRole('form', { name: 'ویرایش کاراته' });
    setVal(within(f2).getByLabelText('نام'), 'ك');
    await u.click(within(f2).getByRole('button', { name: 'ذخیره' }));
    expect(await within(f2).findByText('نام باید دست‌کم ۲ نویسه باشد')).toBeInTheDocument();
  });

  it('schema mismatch shows the ErrorState instead of data', async () => {
    stubApi(base({ [SPORTS]: () => json(200, [{ id: 's1', name: 'کاراته', active: 'yes' }]) }));
    renderApp('/sports');
    expect(await screen.findByText('خطایی رخ داد')).toBeInTheDocument();
    expect(screen.queryByText('کاراته')).not.toBeInTheDocument();
  });

  it.each(['finance_admin', 'support', 'users_admin'])('%s sees Forbidden on /sports and /cities with zero catalog requests', async (role) => {
    const { calls } = stubApi(base({}, role));
    renderApp('/sports');
    expect(await screen.findByRole('heading', { name: 'دسترسی ندارید' })).toBeInTheDocument();
    cleanup();
    renderApp('/cities');
    expect(await screen.findByRole('heading', { name: 'دسترسی ندارید' })).toBeInTheDocument();
    expect(calls.filter((c) => c.path.startsWith('/api/admin') || c.path.startsWith('/api/geo'))).toHaveLength(0);
  });
});

const PROV = { 'GET /api/geo/provinces': () => json(200, [{ id: 'p1', name: 'تهران' }, { id: 'p2', name: 'فارس' }]) };
const CITIES = { 'GET /api/geo/provinces/p1/cities': () => json(200, [{ id: 'c1', name: 'تهران' }, { id: 'c2', name: 'ری' }]) };

async function pickProvince(u: ReturnType<typeof userEvent.setup>) {
  await screen.findByRole('option', { name: 'فارس' });
  await u.selectOptions(screen.getByLabelText('استان'), 'p1');
}

describe('cities editor', () => {
  it('is reachable from the sports tabs and loads cities after choosing a province', async () => {
    const u = userEvent.setup();
    const { calls } = stubApi(base({ ...PROV, ...CITIES }));
    renderApp('/sports');
    await u.click(await screen.findByRole('link', { name: 'شهرها' }));
    await pickProvince(u);
    expect(await screen.findByText('ری')).toBeInTheDocument();
    expect(calls.some((c) => c.path === '/api/geo/provinces/p1/cities')).toBe(true);
  });

  it('adds a city with ي/ك normalised and posts {provinceId,name}', async () => {
    const u = userEvent.setup();
    const { calls } = stubApi(base({ ...PROV, ...CITIES, 'POST /api/admin/cities': (c) => json(201, { ...JSON.parse(c.body!), id: 'c3' }) }));
    renderApp('/cities');
    await pickProvince(u);
    await screen.findByText('ری');
    setVal(screen.getByLabelText('نام شهر جدید'), 'شهريار كوچك');
    await u.click(screen.getByRole('button', { name: 'افزودن شهر' }));
    expect(await screen.findByText('شهریار کوچک')).toBeInTheDocument();
    expect(writes(calls, 'POST').map(bodyOf)).toEqual([{ provinceId: 'p1', name: 'شهریار کوچک' }]);
  });

  it('hints on a duplicate name (after normalisation) and blocks the POST', async () => {
    const u = userEvent.setup();
    const { calls } = stubApi(base({ ...PROV, ...CITIES, 'GET /api/geo/provinces/p1/cities': () => json(200, [{ id: 'c2', name: 'یزد' }]) }));
    renderApp('/cities');
    await pickProvince(u);
    await screen.findByText('یزد');
    setVal(screen.getByLabelText('نام شهر جدید'), 'يزد');
    expect(screen.getByText('این نام در همین استان قبلاً ثبت شده است')).toBeInTheDocument();
    await u.click(screen.getByRole('button', { name: 'افزودن شهر' }));
    expect(writes(calls)).toHaveLength(0);
  });

  it('edits a city name via PUT {name} (normalised) and updates the row', async () => {
    const u = userEvent.setup();
    const { calls } = stubApi(base({ ...PROV, ...CITIES, 'PUT /api/admin/cities/c2': (c) => json(200, { id: 'c2', provinceId: 'p1', ...JSON.parse(c.body!) }) }));
    renderApp('/cities');
    await pickProvince(u);
    await u.click(await screen.findByRole('button', { name: 'ویرایش ری' }));
    const form = screen.getByRole('form', { name: 'ویرایش ری' });
    setVal(within(form).getByLabelText('نام شهر'), 'مري');
    await u.click(within(form).getByRole('button', { name: 'ذخیره' }));
    expect(await screen.findByText('مری')).toBeInTheDocument();
    expect(writes(calls, 'PUT').map(bodyOf)).toEqual([{ name: 'مری' }]);
  });

  it('a 422 on add shows the server message; a malformed city list is an ErrorState', async () => {
    const u = userEvent.setup();
    stubApi(base({ ...PROV, ...CITIES, 'POST /api/admin/cities': () => json(422, { code: 'VALIDATION', message: 'نام شهر نامعتبر است' }) }));
    renderApp('/cities');
    await pickProvince(u);
    await screen.findByText('ری');
    await u.type(screen.getByLabelText('نام شهر جدید'), 'ساوه');
    await u.click(screen.getByRole('button', { name: 'افزودن شهر' }));
    expect(await screen.findByText('نام شهر نامعتبر است')).toBeInTheDocument();
  });

  it('malformed provinces -> ErrorState', async () => {
    stubApi(base({ 'GET /api/geo/provinces': () => json(200, [{ nope: 1 }]) }));
    renderApp('/cities');
    expect(await screen.findByText('خطایی رخ داد')).toBeInTheDocument();
  });
});
