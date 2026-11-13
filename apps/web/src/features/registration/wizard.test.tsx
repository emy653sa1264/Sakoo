import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { json, renderApp } from '@/test-utils';
import { DRAFT_KEY } from './draft';
import { ROLES, ROLE_INFO, type Role } from './model';
import {
  BIRTH, CITIES, MOBILE, NID, PASSWORD, TOKEN, bodyOf, callsTo, chooseRole, err, fill, fillCommon, fillRoleFields, routes, setup, toStep2,
} from './testkit';
import { stubApi } from '@/test-utils';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  vi.useRealTimers();
  sessionStorage.clear();
});

const loc = () => screen.getByTestId('loc');
const labelsOfTextboxes = () => screen.getAllByRole('textbox').map((el) => (el as HTMLInputElement).labels?.[0]?.textContent ?? '');

describe('step 0: role cards', () => {
  it('shows five role cards with title and the one-line description, as a fieldset with a legend', async () => {
    setup();
    const group = await screen.findByRole('group', { name: 'نقش خود را انتخاب کنید' });
    const radios = within(group).getAllByRole('radio');
    expect(radios).toHaveLength(5);
    for (const r of ROLES) {
      expect(within(group).getByRole('radio', { name: new RegExp(ROLE_INFO[r].title) })).toBeInTheDocument();
      expect(within(group).getByText(ROLE_INFO[r].description)).toBeInTheDocument();
    }
    expect(screen.getByRole('list', { name: 'مراحل ثبت‌نام' }).querySelector('[aria-current="step"]')).toHaveTextContent('نقش');
  });

  it('continuing without a choice shows an error and focuses the first card', async () => {
    const { api } = setup();
    await screen.findByRole('radio', { name: /هنرجو/ });
    fireEvent.click(screen.getByRole('button', { name: 'ادامه' }));
    expect(await screen.findByText('نقش خود را انتخاب کنید', { selector: 'p' })).toBeInTheDocument();
    expect(screen.getAllByRole('radio')[0]).toHaveFocus();
    expect(callsTo(api, 'POST', '/api/registration/start')).toHaveLength(0);
  });

  it('the role is locked after choosing; going back needs the explicit button, warns, and resets the role fields', async () => {
    setup();
    await chooseRole('مربی');
    expect(screen.queryAllByRole('radio', { name: /مربی|هنرجو|داور|شخص حقوقی|مدیر باشگاه/ })).toHaveLength(0);
    expect(screen.queryByRole('group', { name: 'نقش خود را انتخاب کنید' })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'بازگشت به انتخاب نقش' }));
    expect(screen.getByRole('alertdialog')).toHaveTextContent('حذف می‌شود');
    fireEvent.click(screen.getByRole('button', { name: 'انصراف' }));
    expect(screen.queryByRole('group', { name: 'نقش خود را انتخاب کنید' })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'بازگشت به انتخاب نقش' }));
    fireEvent.click(screen.getByRole('button', { name: 'بله، بازگردم' }));
    expect(await screen.findByRole('group', { name: 'نقش خود را انتخاب کنید' })).toBeInTheDocument();
  });
});

describe('step 2: role fields are exactly the v1.1 set', () => {
  const EXPECTED: Record<Role, string[]> = {
    student: ['نام باشگاه (اختیاری)'],
    trainer: ['سطح حکم', 'سابقهٔ مربیگری (سال)', 'باشگاه (اختیاری)'],
    club_manager: ['نام باشگاه', 'شمارهٔ پروانه', 'تاریخ صدور پروانه (شمسی)', 'تاریخ انقضای پروانه (شمسی)'],
    organization: ['نام حقوقی', 'شناسهٔ ملی', 'شمارهٔ ثبت', 'نام نماینده', 'سمت نماینده'],
    referee: ['سطح داوری', 'سابقهٔ داوری (سال)', 'شمارهٔ حکم داوری'],
  };
  it.each(ROLES)('%s', async (role) => {
    const { api } = setup();
    await toStep2(ROLE_INFO[role].title);
    expect(labelsOfTextboxes()).toEqual(EXPECTED[role]);
    const start = screen.getByRole('button', { name: /ایجاد حساب/ });
    fireEvent.click(start);
    if (role === 'student') {
      // no required role field, but the terms must still be accepted
      expect(await screen.findByText('برای ادامه باید قوانین را بپذیرید')).toBeInTheDocument();
    } else {
      expect((await screen.findAllByText('این فیلد الزامی است')).length).toBeGreaterThan(0);
      const firstRequired = screen.getAllByRole('textbox')[0];
      expect(firstRequired).toHaveFocus();
      expect(firstRequired).toHaveAttribute('aria-invalid', 'true');
    }
    expect(callsTo(api, 'POST', '/api/registration/start')).toHaveLength(0);
    fillRoleFields(role);
    fireEvent.click(screen.getByRole('checkbox', { name: /می‌پذیرم/ }));
    fireEvent.click(start);
    await waitFor(() => expect(callsTo(api, 'POST', '/api/registration/start')).toHaveLength(1));
  }, 30_000);

  it('licence expiry in the past blocks Next; Persian digits are accepted for numbers', async () => {
    const { api } = setup();
    await toStep2('مدیر باشگاه');
    fillRoleFields('club_manager');
    fill('تاریخ انقضای پروانه (شمسی)', '۱۴۰۴/۰۱/۰۱');
    fireEvent.click(screen.getByRole('checkbox', { name: /می‌پذیرم/ }));
    fireEvent.click(screen.getByRole('button', { name: /ایجاد حساب/ }));
    expect(await screen.findByText('تاریخ انقضا باید در آینده باشد')).toBeInTheDocument();
    expect(screen.getByLabelText('تاریخ انقضای پروانه (شمسی)')).toHaveFocus();
    expect(callsTo(api, 'POST', '/api/registration/start')).toHaveLength(0);
  }, 20_000);
});

describe('step 1: common fields', () => {
  it('Next is blocked until valid; errors are inline, the first invalid field gets focus, nothing is sent', async () => {
    const { api } = setup();
    await chooseRole('هنرجو');
    fireEvent.click(screen.getByRole('button', { name: 'ادامه' }));
    expect(await screen.findByLabelText('نام')).toHaveFocus();
    expect(screen.getByLabelText('کد ملی')).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getAllByRole('alert').length).toBeGreaterThan(5);
    expect(screen.getByRole('heading', { name: /اطلاعات پایه/ })).toBeInTheDocument();
    expect(api.calls.filter((c) => c.method === 'POST')).toHaveLength(0);
  });

  it('Persian digits are normalised in national ID, mobile and birth date; checksum is enforced', async () => {
    setup();
    await chooseRole('هنرجو');
    fill('کد ملی', '۰۴۹۹۳۷۰۸۹۹');
    expect(screen.getByLabelText('کد ملی')).toHaveValue(NID);
    fill('شمارهٔ موبایل', '۰۹۱۲۳۴۵۶۷۸۹');
    expect(screen.getByLabelText('شمارهٔ موبایل')).toHaveValue(MOBILE);
    fill(/تاریخ تولد/, '۱۳۸۰/۰۵/۱۰');
    expect(screen.getByLabelText(/تاریخ تولد/)).toHaveValue(BIRTH);
    fill('کد ملی', '1234567890');
    fireEvent.click(screen.getByRole('button', { name: 'ادامه' }));
    expect(await screen.findByText('کد ملی معتبر نیست')).toBeInTheDocument();
  });

  it('impossible and out-of-range birth dates are rejected with a message', async () => {
    setup();
    await chooseRole('هنرجو');
    fill(/تاریخ تولد/, '1380/12/30');
    fireEvent.click(screen.getByRole('button', { name: 'ادامه' }));
    expect(await screen.findByText(/تاریخ شمسی معتبر نیست/)).toBeInTheDocument();
    fill(/تاریخ تولد/, '1404/01/01');
    fireEvent.click(screen.getByRole('button', { name: 'ادامه' }));
    expect(await screen.findByText('سن باید حداقل ۵ سال باشد')).toBeInTheDocument();
    fill(/تاریخ تولد/, '1300/01/01');
    fireEvent.click(screen.getByRole('button', { name: 'ادامه' }));
    expect(await screen.findByText('سن نباید بیش از ۱۰۰ سال باشد')).toBeInTheDocument();
  });

  it('password rules, strength hint and show/hide', async () => {
    setup();
    await chooseRole('هنرجو');
    fill('رمز عبور', 'abc');
    expect(screen.getByText('قدرت رمز عبور: ضعیف')).toBeInTheDocument();
    fill('رمز عبور', PASSWORD);
    expect(screen.getByText(/قدرت رمز عبور: (متوسط|قوی)/)).toBeInTheDocument();
    fill('تکرار رمز عبور', 'different1');
    fireEvent.click(screen.getByRole('button', { name: 'ادامه' }));
    expect(await screen.findByText('تکرار رمز عبور با رمز عبور یکسان نیست')).toBeInTheDocument();
    const pw = screen.getByLabelText('رمز عبور');
    expect(pw).toHaveAttribute('type', 'password');
    fireEvent.click(screen.getByRole('button', { name: 'نمایش رمز عبور' }));
    expect(pw).toHaveAttribute('type', 'text');
    fill('رمز عبور', '12345678');
    fireEvent.click(screen.getByRole('button', { name: 'ادامه' }));
    expect(await screen.findByText(/حداقل ۸ نویسه و شامل حرف انگلیسی و رقم/)).toBeInTheDocument();
  });

  it('city is disabled until a province is chosen, cleared when the province changes, and searchable with ي/ك/ZWNJ normalisation', async () => {
    setup();
    await chooseRole('هنرجو');
    const city = () => screen.getByLabelText('شهر') as HTMLSelectElement;
    expect(city()).toBeDisabled();
    await waitFor(() => expect(within(screen.getByLabelText('استان')).getAllByRole('option')).toHaveLength(3));
    fill('استان', 'p1');
    await waitFor(() => expect(city()).toBeEnabled());
    await waitFor(() => expect(within(city()).getAllByRole('option')).toHaveLength(CITIES.p1.length + 1));
    fill('شهر', 'c2');
    expect(city().value).toBe('c2');
    // search: Persian kaf finds the city stored with an Arabic kaf; the selection stays listed
    fill('جست‌وجوی شهر (اختیاری)', 'کرمانشاه');
    expect(within(city()).getAllByRole('option').map((o) => o.textContent)).toEqual(['انتخاب شهر', 'شیراز', 'كرمانشاه']);
    fill('جست‌وجوی شهر (اختیاری)', 'ميبد'); // Arabic yeh, no ZWNJ
    expect(within(city()).getAllByRole('option').map((o) => o.textContent)).toContain('می‌بد');
    fill('جست‌وجوی شهر (اختیاری)', 'نامعلوم');
    expect(screen.getByText('شهری با این نام پیدا نشد')).toBeInTheDocument();
    // changing the province clears the city and the search
    fill('استان', 'p2');
    expect(city().value).toBe('');
    expect(screen.getByLabelText('جست‌وجوی شهر (اختیاری)')).toHaveValue('');
    await waitFor(() => expect(within(city()).getAllByRole('option').map((o) => o.textContent)).toEqual(['انتخاب شهر', 'شهر دو']));
    fill('استان', '');
    expect(city()).toBeDisabled();
  });

  it('lists come from the API: province, city and sport options are exactly what the server returned', async () => {
    const api = stubApi(routes({ 'GET /api/sports': () => json(200, [{ id: 'x1', name: 'فقط این رشته' }]) }));
    renderApp('/register');
    await chooseRole('هنرجو');
    await waitFor(() => expect(within(screen.getByLabelText('رشتهٔ ورزشی')).getAllByRole('option').map((o) => o.textContent)).toEqual(['انتخاب رشته', 'فقط این رشته']));
    expect(callsTo(api, 'GET', '/api/geo/provinces')).toHaveLength(1);
  });

  it('a malformed list response is an error state with retry', async () => {
    setup({ 'GET /api/sports': () => json(200, { not: 'a list' }) });
    await chooseRole('هنرجو');
    expect(await screen.findByText('بارگذاری فهرست استان، شهر یا رشته ناموفق بود.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'تلاش دوباره' })).toBeInTheDocument();
  });

  it('no province, city or sport names are hard-coded in the registration sources', () => {
    const dir = import.meta.dirname;
    const walk = (d: string): string[] =>
      readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(d, e.name)) : /\.tsx?$/.test(e.name) && !/\.test\.|testkit/.test(e.name) ? [path.join(d, e.name)] : []));
    const text = walk(dir).map((f) => readFileSync(f, 'utf8')).join('\n');
    for (const name of ['تهران', 'شیراز', 'اصفهان', 'مشهد', 'تبریز', 'خوزستان', 'فارس', 'تکواندو', 'کاراته', 'جودو', 'ووشو', 'کشتی', 'بوکس', 'فوتبال', 'والیبال']) {
      expect(text).not.toContain(name);
    }
    expect(text).toContain('/api/geo/provinces');
    expect(text).toContain('/api/sports');
  });
});

describe('creating the account (POST /api/registration/start)', () => {
  it('sends exactly the agreed body and no Authorization header; the token is then used as bearer', async () => {
    const { api } = setup();
    await toStep2('مربی');
    fillRoleFields('trainer');
    fireEvent.click(screen.getByRole('checkbox', { name: /می‌پذیرم/ }));
    fireEvent.click(screen.getByRole('button', { name: /ایجاد حساب/ }));
    await screen.findByRole('heading', { name: /^مدارک/ });
    const call = callsTo(api, 'POST', '/api/registration/start')[0];
    expect(call.headers.get('authorization')).toBeNull();
    const body = bodyOf(api, 'POST', '/api/registration/start')!;
    expect(Object.keys(body).sort()).toEqual(
      ['role', 'firstName', 'lastName', 'nationalId', 'birthDate', 'gender', 'mobile', 'password', 'passwordConfirm', 'provinceId', 'cityId', 'sportId', 'acceptTerms', 'roleFields'].sort(),
    );
    expect(body).toMatchObject({
      role: 'trainer', firstName: 'علی', lastName: 'رضایی', nationalId: NID, birthDate: '2001-08-01', gender: 'male', mobile: MOBILE,
      provinceId: 'p1', cityId: 'c2', sportId: 's1', acceptTerms: true, roleFields: { level: 'درجه ۲', yearsOfExperience: 5 },
    });
    const docs = callsTo(api, 'GET', '/api/documents')[0];
    expect(docs.headers.get('authorization')).toBe(`Bearer ${TOKEN}`);
  }, 20_000);

  it('NATIONAL_ID_TAKEN shows on the national-ID field and sends the user back to step 1 with focus there', async () => {
    setup({ 'POST /api/registration/start': () => err(409, 'NATIONAL_ID_TAKEN', 'این کد ملی قبلاً ثبت شده است') });
    await toStep2('هنرجو');
    fireEvent.click(screen.getByRole('checkbox', { name: /می‌پذیرم/ }));
    fireEvent.click(screen.getByRole('button', { name: /ایجاد حساب/ }));
    expect(await screen.findByRole('heading', { name: /اطلاعات پایه/ })).toBeInTheDocument();
    const field = screen.getByLabelText('کد ملی');
    expect(field).toHaveAttribute('aria-invalid', 'true');
    expect(field).toHaveAccessibleDescription('این کد ملی قبلاً ثبت شده است');
    await waitFor(() => expect(field).toHaveFocus());
    expect(sessionStorage.getItem(DRAFT_KEY)).not.toContain('"token":"');
  }, 20_000);

  it('MOBILE_TAKEN shows on the mobile field', async () => {
    setup({ 'POST /api/registration/start': () => err(409, 'MOBILE_TAKEN', 'این شماره قبلاً ثبت شده است') });
    await toStep2('هنرجو');
    fireEvent.click(screen.getByRole('checkbox', { name: /می‌پذیرم/ }));
    fireEvent.click(screen.getByRole('button', { name: /ایجاد حساب/ }));
    await screen.findByRole('heading', { name: /اطلاعات پایه/ });
    expect(screen.getByLabelText('شمارهٔ موبایل')).toHaveAccessibleDescription('این شماره قبلاً ثبت شده است');
    await waitFor(() => expect(screen.getByLabelText('شمارهٔ موبایل')).toHaveFocus());
  }, 20_000);

  it('VALIDATION_FAILED focuses the first named field (and goes to the step that owns it)', async () => {
    setup({ 'POST /api/registration/start': () => err(400, 'VALIDATION_FAILED', 'ورودی نامعتبر', { fields: ['roleFields.level'] }) });
    await toStep2('مربی');
    fillRoleFields('trainer');
    fireEvent.click(screen.getByRole('checkbox', { name: /می‌پذیرم/ }));
    fireEvent.click(screen.getByRole('button', { name: /ایجاد حساب/ }));
    await waitFor(() => expect(screen.getByLabelText('سطح حکم')).toHaveFocus());
    expect(screen.getByLabelText('سطح حکم')).toHaveAttribute('aria-invalid', 'true');
  }, 20_000);

  it('VALIDATION_FAILED naming a common field goes back to step 1', async () => {
    setup({ 'POST /api/registration/start': () => err(400, 'VALIDATION_FAILED', 'ورودی نامعتبر', { fields: [{ field: 'birthDate' }, 'mobile'] }) });
    await toStep2('هنرجو');
    fireEvent.click(screen.getByRole('checkbox', { name: /می‌پذیرم/ }));
    fireEvent.click(screen.getByRole('button', { name: /ایجاد حساب/ }));
    await screen.findByRole('heading', { name: /اطلاعات پایه/ });
    await waitFor(() => expect(screen.getByLabelText(/تاریخ تولد/)).toHaveFocus());
  }, 20_000);

  it('a malformed 201 answer is an error state, never an advance', async () => {
    setup({ 'POST /api/registration/start': () => json(201, { token: 'wrong-shape' }) });
    await toStep2('هنرجو');
    fireEvent.click(screen.getByRole('checkbox', { name: /می‌پذیرم/ }));
    fireEvent.click(screen.getByRole('button', { name: /ایجاد حساب/ }));
    expect(await screen.findByText(/پاسخ نامعتبر/)).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: /اطلاعات تکمیلی/ })).toBeInTheDocument();
  }, 20_000);

  it('a double-click on the account button sends ONE request', async () => {
    let release: (r: Response) => void = () => {};
    const gate = new Promise<Response>((r) => (release = r));
    const { api } = setup({ 'POST /api/registration/start': () => gate });
    await toStep2('هنرجو');
    fireEvent.click(screen.getByRole('checkbox', { name: /می‌پذیرم/ }));
    const btn = screen.getByRole('button', { name: /ایجاد حساب/ });
    fireEvent.click(btn);
    fireEvent.click(btn);
    fireEvent.submit(btn.closest('form')!);
    await waitFor(() => expect(callsTo(api, 'POST', '/api/registration/start')).toHaveLength(1));
    release(json(201, { registrationToken: TOKEN, expiresInSeconds: 3600 }));
    await screen.findByRole('heading', { name: /^مدارک/ });
    expect(callsTo(api, 'POST', '/api/registration/start')).toHaveLength(1);
  }, 20_000);

  it('offline: shows the offline message, sends nothing and does not advance', async () => {
    const { api } = setup();
    await toStep2('هنرجو');
    fireEvent.click(screen.getByRole('checkbox', { name: /می‌پذیرم/ }));
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    fireEvent.click(screen.getByRole('button', { name: /ایجاد حساب/ }));
    expect(await screen.findByText('اتصال اینترنت برقرار نیست')).toBeInTheDocument();
    expect(callsTo(api, 'POST', '/api/registration/start')).toHaveLength(0);
    expect(screen.getByRole('heading', { name: /اطلاعات تکمیلی/ })).toBeInTheDocument();
  }, 20_000);

  it('a network failure (fetch rejects) shows the offline message and does not advance', async () => {
    setup({ 'POST /api/registration/start': () => Promise.reject(new TypeError('Failed to fetch')) });
    await toStep2('هنرجو');
    fireEvent.click(screen.getByRole('checkbox', { name: /می‌پذیرم/ }));
    fireEvent.click(screen.getByRole('button', { name: /ایجاد حساب/ }));
    expect(await screen.findByText('اتصال اینترنت برقرار نیست')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: /اطلاعات تکمیلی/ })).toBeInTheDocument();
  }, 20_000);
});

describe('draft persistence', () => {
  it('stores non-secret fields only: no password, confirmation or code anywhere in sessionStorage', async () => {
    setup();
    await toStep2('مربی');
    fillRoleFields('trainer');
    const draft = () => sessionStorage.getItem(DRAFT_KEY) ?? '';
    expect(draft()).toContain(NID);
    expect(draft()).not.toContain(PASSWORD);
    fireEvent.click(screen.getByRole('checkbox', { name: /می‌پذیرم/ }));
    fireEvent.click(screen.getByRole('button', { name: /ایجاد حساب/ }));
    await screen.findByRole('heading', { name: /^مدارک/ });
    expect(draft()).toContain(TOKEN);
    expect(draft()).not.toContain(PASSWORD);
    expect(Object.keys(sessionStorage).length).toBe(1);
    expect(JSON.stringify(Object.entries(localStorage))).not.toContain(PASSWORD);
  }, 20_000);

  it('a reload restores the step and the entered fields, but the password must be typed again', async () => {
    const first = setup();
    await toStep2('مربی');
    fillRoleFields('trainer');
    first.view.unmount();
    renderApp('/register');
    expect(await screen.findByRole('heading', { name: /اطلاعات تکمیلی/ })).toBeInTheDocument();
    expect(screen.getByLabelText('سطح حکم')).toHaveValue('درجه ۲');
    fireEvent.click(screen.getByRole('checkbox', { name: /می‌پذیرم/ }));
    fireEvent.click(screen.getByRole('button', { name: /ایجاد حساب/ }));
    // the password is gone: the user is sent back to step 1 with the password field flagged
    await screen.findByRole('heading', { name: /اطلاعات پایه/ });
    expect(screen.getByLabelText('کد ملی')).toHaveValue(NID);
    expect(screen.getByLabelText('رمز عبور')).toHaveValue('');
    await waitFor(() => expect(screen.getByLabelText('رمز عبور')).toHaveFocus());
  }, 30_000);

  it('a reload after the account exists resumes at the documents step with the token (and fetches statuses)', async () => {
    const first = setup({ 'GET /api/documents': () => json(200, [{ id: 'd-profile_photo', type: 'profile_photo', status: 'uploaded' }]) });
    await toStep2('هنرجو');
    fireEvent.click(screen.getByRole('checkbox', { name: /می‌پذیرم/ }));
    fireEvent.click(screen.getByRole('button', { name: /ایجاد حساب/ }));
    await screen.findByRole('heading', { name: /^مدارک/ });
    first.view.unmount();
    const api2 = stubApi(routes({ 'GET /api/documents': () => json(200, [{ id: 'd-profile_photo', type: 'profile_photo', status: 'uploaded' }]) }));
    renderApp('/register');
    expect(await screen.findByRole('heading', { name: /^مدارک/ })).toBeInTheDocument();
    await waitFor(() => expect(screen.getByTestId('doc-status-profile_photo')).toHaveTextContent('بارگذاری شد'));
    expect(callsTo(api2, 'GET', '/api/documents')[0].headers.get('authorization')).toBe(`Bearer ${TOKEN}`);
    expect(screen.getByRole('button', { name: 'ادامه به تأیید موبایل' })).toBeEnabled();
  }, 30_000);

  it('an expired token in the draft is discarded: the flow starts at step 0', async () => {
    sessionStorage.setItem(
      DRAFT_KEY,
      JSON.stringify({ v: 1, step: 3, role: 'student', common: { firstName: 'x', lastName: 'y', nationalId: NID, birthDate: BIRTH, gender: 'male', mobile: MOBILE, provinceId: 'p1', cityId: 'c1', sportId: 's1' }, roleFields: {}, token: TOKEN, tokenExpiresAt: Date.now() - 1000, otpVerified: false }),
    );
    setup();
    expect(await screen.findByRole('group', { name: 'نقش خود را انتخاب کنید' })).toBeInTheDocument();
  });

  it('401 on a registration route shows «نشست ثبت‌نام منقضی شده است», restarts at step 0 and keeps nothing', async () => {
    const first = setup();
    await toStep2('هنرجو');
    fireEvent.click(screen.getByRole('checkbox', { name: /می‌پذیرم/ }));
    fireEvent.click(screen.getByRole('button', { name: /ایجاد حساب/ }));
    await screen.findByRole('heading', { name: /^مدارک/ });
    first.view.unmount();
    stubApi(routes({ 'GET /api/documents': () => err(401, 'UNAUTHENTICATED', 'نشست نامعتبر است') }));
    renderApp('/register');
    expect(await screen.findByText(/نشست ثبت‌نام منقضی شده است/)).toBeInTheDocument();
    expect(screen.getByRole('group', { name: 'نقش خود را انتخاب کنید' })).toBeInTheDocument();
    await waitFor(() => expect(sessionStorage.getItem(DRAFT_KEY) ?? '').not.toContain(TOKEN));
    expect(sessionStorage.getItem(DRAFT_KEY) ?? '').not.toContain(NID);
  }, 30_000);

  it('the token lifetime ends the session while the page is open', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'], shouldAdvanceTime: true });
    sessionStorage.setItem(
      DRAFT_KEY,
      JSON.stringify({ v: 1, step: 3, role: 'student', common: { firstName: 'x', lastName: 'y', nationalId: NID, birthDate: BIRTH, gender: 'male', mobile: MOBILE, provinceId: 'p1', cityId: 'c1', sportId: 's1' }, roleFields: {}, token: TOKEN, tokenExpiresAt: Date.now() + 60_000, otpVerified: false }),
    );
    setup();
    expect(await screen.findByRole('heading', { name: /^مدارک/ })).toBeInTheDocument();
    await vi.advanceTimersByTimeAsync(61_000);
    expect(await screen.findByText(/نشست ثبت‌نام منقضی شده است/)).toBeInTheDocument();
    expect(loc()).toHaveTextContent('/register');
  });
});

describe('/terms placeholder', () => {
  it('says the text is provided by the administrator and invents no legal text', async () => {
    stubApi(routes());
    renderApp('/terms');
    expect(await screen.findByRole('heading', { name: 'قوانین و شرایط استفاده' })).toBeInTheDocument();
    expect(screen.getByText(/متن قوانین توسط مدیر سامانه ارائه می‌شود/)).toBeInTheDocument();
  });
});
