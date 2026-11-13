import { QueryClient } from '@tanstack/react-query';
import { act, cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { json, loggedOut, meAs, renderApp, settingsWith, stubApi, USER, userOf, type Handler } from '@/test-utils';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.useRealTimers();
  localStorage.clear();
  sessionStorage.clear();
});

const NID = '0499370899'; // checksum-valid test ID
const NID_FA = '۰۴۹۹۳۷۰۸۹۹';
const MOBILE = '09123456789';
const MOBILE_FA = '۰۹۱۲۳۴۵۶۷۸۹';
const PASSWORD = 'dummy-Pass-123';
const LOGIN = 'POST /api/auth/login';
const OTP_REQ = 'POST /api/auth/otp/request';
const OTP_VERIFY = 'POST /api/auth/otp/verify';

const err = (status: number, code: string, message: string, headers: Record<string, string> = {}) => json(status, { code, message }, headers);
const ok = (user: object = USER) => json(200, { user });
const guest = (routes: Record<string, Handler> = {}) => stubApi({ ...loggedOut, ...settingsWith({}), ...routes });
const loc = () => screen.getByTestId('loc');
const bodyOf = (api: ReturnType<typeof stubApi>, key: string) => {
  const [method, path] = key.split(' ');
  const c = api.calls.find((x) => x.method === method && x.path === path);
  return c ? (JSON.parse(c.body ?? 'null') as Record<string, unknown>) : undefined;
};
const authCalls = (api: ReturnType<typeof stubApi>) => api.calls.filter((c) => c.method === 'POST');

async function openLogin(path = '/login') {
  renderApp(path);
  return screen.findByLabelText('کد ملی');
}
function fill(label: string, value: string) {
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
}
const submitButton = () => screen.getByRole('button', { name: /ورود/ });
function fillPasswordForm(nid = NID, pw = PASSWORD) {
  fill('کد ملی', nid);
  fill('رمز عبور', pw);
}
function showOtpTab() {
  fireEvent.click(screen.getByRole('tab', { name: /موبایل/ }));
}
async function toCodeStep(api: ReturnType<typeof stubApi>) {
  showOtpTab();
  fill('شمارهٔ موبایل', MOBILE);
  fireEvent.click(screen.getByRole('button', { name: 'ارسال کد' }));
  await screen.findByLabelText('کد تأیید');
  expect(api.count(OTP_REQ)).toBe(1);
}
const advance = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });
const fakeClock = () => vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'Date'] });

describe('password login', () => {
  it('invalid national ID shows an inline Persian error and sends nothing', async () => {
    const api = guest();
    await openLogin();
    const before = api.calls.length;
    fillPasswordForm('1234567890', PASSWORD);
    fireEvent.click(submitButton());
    expect(await screen.findByText('کد ملی معتبر نیست')).toBeInTheDocument();
    expect(api.calls.length).toBe(before);
  });

  it('an empty password is rejected inline without a request', async () => {
    const api = guest();
    await openLogin();
    const before = api.calls.length;
    fillPasswordForm(NID, '');
    fireEvent.click(submitButton());
    expect(await screen.findByText('رمز عبور را وارد کنید')).toBeInTheDocument();
    expect(api.calls.length).toBe(before);
  });

  it('Persian digits typed are sent as Latin, with the web headers and only the two fields', async () => {
    const api = guest({ [LOGIN]: () => ok() });
    await openLogin();
    expect(screen.getByLabelText('کد ملی')).toHaveAttribute('autocomplete', 'username');
    expect(screen.getByLabelText('رمز عبور')).toHaveAttribute('autocomplete', 'current-password');
    fillPasswordForm(NID_FA);
    expect(screen.getByLabelText('کد ملی')).toHaveValue(NID);
    fireEvent.click(submitButton());
    await waitFor(() => expect(api.count(LOGIN)).toBe(1));
    expect(bodyOf(api, LOGIN)).toEqual({ nationalId: NID, password: PASSWORD });
    const call = api.calls.find((c) => c.path === '/api/auth/login')!;
    expect(call.headers.get('x-requested-with')).toBe('sakko-web');
  });

  it('wrong password shows the server message, keeps the form and clears the password', async () => {
    guest({ [LOGIN]: () => err(401, 'AUTH_INVALID_CREDENTIALS', 'کد ملی یا رمز عبور نادرست است.') });
    await openLogin();
    fillPasswordForm();
    fireEvent.click(submitButton());
    expect(await screen.findByText('کد ملی یا رمز عبور نادرست است.')).toBeInTheDocument();
    expect(screen.getByLabelText('کد ملی')).toHaveValue(NID);
    expect(screen.getByLabelText('رمز عبور')).toHaveValue('');
    expect(submitButton()).toBeEnabled();
    expect(loc()).toHaveTextContent('/login');
  });

  it('the password is hidden by default and the toggle reveals it (aria-pressed)', async () => {
    guest();
    await openLogin();
    const pw = screen.getByLabelText('رمز عبور');
    const toggle = screen.getByRole('button', { name: 'نمایش رمز عبور' });
    expect(pw).toHaveAttribute('type', 'password');
    expect(toggle).toHaveAttribute('aria-pressed', 'false');
    fireEvent.click(toggle);
    expect(pw).toHaveAttribute('type', 'text');
    expect(toggle).toHaveAttribute('aria-pressed', 'true');
  });

  it('the form posts (never GET) so credentials cannot reach the URL', async () => {
    guest();
    const nid = await openLogin();
    expect(nid.closest('form')).toHaveAttribute('method', 'post');
  });

  it('disables submit while pending and a synchronous double submit sends one request', async () => {
    let release!: (r: Response) => void;
    const api = guest({ [LOGIN]: () => new Promise<Response>((r) => (release = r)) });
    await openLogin();
    fillPasswordForm();
    const form = screen.getByLabelText('کد ملی').closest('form')!;
    fireEvent.submit(form);
    fireEvent.submit(form);
    await waitFor(() => expect(submitButton()).toBeDisabled());
    expect(api.count(LOGIN)).toBe(1);
    release(ok());
    await waitFor(() => expect(loc()).toHaveTextContent('/panel'));
    expect(api.count(LOGIN)).toBe(1);
  });

  it('LOGIN_LOCKED shows the message with a live countdown and re-enables submit at the end', async () => {
    guest({ [LOGIN]: () => err(429, 'LOGIN_LOCKED', 'تعداد تلاش‌های ناموفق ورود بیش از حد مجاز است.', { 'retry-after': '120' }) });
    await openLogin();
    fakeClock();
    fillPasswordForm();
    fireEvent.click(submitButton());
    expect(await screen.findByText(/بیش از حد مجاز/)).toBeInTheDocument();
    expect(submitButton()).toBeDisabled();
    expect(screen.getByText('۰۲:۰۰')).toBeInTheDocument();
    await advance(61_000);
    expect(screen.getByText('۰۰:۵۹')).toBeInTheDocument();
    expect(submitButton()).toBeDisabled();
    await advance(60_000);
    expect(screen.queryByText(/زمان باقی‌مانده/)).not.toBeInTheDocument();
    expect(submitButton()).toBeEnabled();
  });

  it('503 shows the unavailable message', async () => {
    guest({ [LOGIN]: () => err(503, 'SERVICE_UNAVAILABLE', 'متن سرور') });
    await openLogin();
    fillPasswordForm();
    fireEvent.click(submitButton());
    expect(await screen.findByText('سرویس موقتاً در دسترس نیست')).toBeInTheDocument();
  });

  it('offline shows the offline message and never a success state', async () => {
    guest({ [LOGIN]: () => Promise.reject(new TypeError('Failed to fetch')) });
    await openLogin();
    fillPasswordForm();
    fireEvent.click(submitButton());
    expect(await screen.findByText('اتصال اینترنت برقرار نیست')).toBeInTheDocument();
    expect(loc()).toHaveTextContent('/login');
    expect(screen.queryByRole('button', { name: /علی/ })).not.toBeInTheDocument();
  });

  it.each([
    ['ACCOUNT_SUSPENDED', 'حساب کاربری شما موقتاً تعلیق شده است.'],
    ['ACCOUNT_BLOCKED', 'حساب کاربری شما مسدود شده است.'],
  ])('403 %s shows the server message', async (code, message) => {
    guest({ [LOGIN]: () => err(403, code, message) });
    await openLogin();
    fillPasswordForm();
    fireEvent.click(submitButton());
    expect(await screen.findByText(message)).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'ادامهٔ ثبت‌نام' })).not.toBeInTheDocument();
  });

  it('403 ACCOUNT_UNVERIFIED shows the message and a link to resume registration', async () => {
    guest({ [LOGIN]: () => err(403, 'ACCOUNT_UNVERIFIED', 'شماره موبایل شما هنوز تأیید نشده است.') });
    await openLogin();
    fillPasswordForm();
    fireEvent.click(submitButton());
    const link = await screen.findByRole('link', { name: 'ادامهٔ ثبت‌نام' });
    expect(link).toHaveAttribute('href', '/register');
  });

  it('Enter submits and the tab order is national ID, password, show/hide, submit', async () => {
    const api = guest({ [LOGIN]: () => ok() });
    const nid = await openLogin();
    const u = userEvent.setup();
    await u.click(nid);
    await u.keyboard(NID);
    await u.tab();
    expect(screen.getByLabelText('رمز عبور')).toHaveFocus();
    await u.keyboard(PASSWORD);
    await u.tab();
    expect(screen.getByRole('button', { name: 'نمایش رمز عبور' })).toHaveFocus();
    await u.tab();
    expect(submitButton()).toHaveFocus();
    await u.click(screen.getByLabelText('رمز عبور'));
    await u.keyboard('{Enter}');
    await waitFor(() => expect(api.count(LOGIN)).toBe(1));
  });
});

describe('redirects after login', () => {
  it.each([
    ['unverified', '/register'],
    ['pending_review', '/status'],
    ['rejected', '/status'],
    ['suspended', '/status'],
    ['blocked', '/status'],
    ['approved', '/panel'],
  ])('status %s goes to %s', async (status, target) => {
    guest({ [LOGIN]: () => ok({ ...USER, status }) });
    await openLogin();
    fillPasswordForm();
    fireEvent.click(submitButton());
    await waitFor(() => expect(loc()).toHaveTextContent(target));
  });

  it('staff roles go to the staff notice', async () => {
    guest({ [LOGIN]: () => ok(userOf('users_admin')) });
    await openLogin();
    fillPasswordForm();
    fireEvent.click(submitButton());
    await waitFor(() => expect(loc()).toHaveTextContent('/staff-notice'));
  });

  it('honours a safe next for an approved user', async () => {
    guest({ [LOGIN]: () => ok(), 'GET /api/auth/me': () => err(401, 'UNAUTHENTICATED', 'x') });
    await openLogin('/login?next=%2Fprofile');
    fillPasswordForm();
    fireEvent.click(submitButton());
    await waitFor(() => expect(loc()).toHaveTextContent('/profile'));
  });

  it.each(['//evil.com', 'https://evil.com', '/\\evil.com', '/%2f%2fevil.com', 'javascript:alert(1)', '/login'])('ignores the unsafe next %j', async (next) => {
    guest({ [LOGIN]: () => ok() });
    await openLogin(`/login?next=${encodeURIComponent(next)}`);
    fillPasswordForm();
    fireEvent.click(submitButton());
    await waitFor(() => expect(loc()).toHaveTextContent('/panel'));
  });

  it('a pending user does not follow next', async () => {
    guest({ [LOGIN]: () => ok({ ...USER, status: 'pending_review' }) });
    await openLogin('/login?next=%2Fprofile');
    fillPasswordForm();
    fireEvent.click(submitButton());
    await waitFor(() => expect(loc()).toHaveTextContent('/status'));
  });

  it('an already signed-in visit to /login redirects (and does not loop on next=/login)', async () => {
    stubApi({ ...meAs(USER), ...settingsWith({}) });
    renderApp('/login');
    await waitFor(() => expect(loc()).toHaveTextContent('/panel'));
    cleanup();
    stubApi({ ...meAs(USER), ...settingsWith({}) });
    renderApp('/login?next=%2Flogin');
    await waitFor(() => expect(loc().textContent).toBe('/panel'));
  });

  it('a signed-in pending user visiting /login lands on /status', async () => {
    stubApi({ ...meAs({ ...USER, status: 'pending_review' }), ...settingsWith({}) });
    renderApp('/login');
    await waitFor(() => expect(loc()).toHaveTextContent('/status'));
  });

  it('a 401 on session restore shows the login form, not an error screen', async () => {
    guest();
    expect(await openLogin()).toBeInTheDocument();
    expect(screen.queryByText('تلاش دوباره')).not.toBeInTheDocument();
  });
});

describe('otp login', () => {
  const otpOk = () => json(202, { expiresInSeconds: 120, resendAfterSeconds: 30 });

  it('invalid mobile is rejected inline without a request', async () => {
    const api = guest();
    await openLogin();
    showOtpTab();
    const before = api.calls.length;
    fill('شمارهٔ موبایل', '0812');
    fireEvent.click(screen.getByRole('button', { name: 'ارسال کد' }));
    expect(await screen.findByText('شمارهٔ موبایل معتبر نیست')).toBeInTheDocument();
    expect(api.calls.length).toBe(before);
  });

  it('requests a code with a Latin mobile and shows the neutral text on step 2', async () => {
    const api = guest({ [OTP_REQ]: otpOk });
    await openLogin();
    showOtpTab();
    fill('شمارهٔ موبایل', MOBILE_FA);
    fireEvent.click(screen.getByRole('button', { name: 'ارسال کد' }));
    const code = await screen.findByLabelText('کد تأیید');
    expect(bodyOf(api, OTP_REQ)).toEqual({ mobile: MOBILE, purpose: 'login' });
    expect(screen.getByText(/اگر این شماره ثبت شده باشد، کد ارسال می‌شود/)).toBeInTheDocument();
    expect(code).toHaveAttribute('inputmode', 'numeric');
    expect(code).toHaveAttribute('autocomplete', 'one-time-code');
  });

  it('the resend button is disabled with a live countdown until resendAfterSeconds passes', async () => {
    const api = guest({ [OTP_REQ]: otpOk });
    await openLogin();
    fakeClock();
    await toCodeStep(api);
    const resend = () => screen.getByRole('button', { name: /ارسال دوبارهٔ کد/ });
    expect(resend()).toBeDisabled();
    expect(resend()).toHaveTextContent('۰۰:۳۰');
    await advance(29_000);
    expect(resend()).toBeDisabled();
    await advance(1_000);
    expect(resend()).toBeEnabled();
    fireEvent.click(resend());
    await waitFor(() => expect(api.count(OTP_REQ)).toBe(2));
    expect(resend()).toBeDisabled();
  });

  it('OTP_TOO_SOON on resend restarts the countdown from Retry-After', async () => {
    const api = guest({ [OTP_REQ]: (_c, n) => (n === 1 ? otpOk() : err(429, 'OTP_TOO_SOON', 'کد تأیید به‌تازگی ارسال شده است.', { 'retry-after': '20' })) });
    await openLogin();
    fakeClock();
    await toCodeStep(api);
    await advance(30_000);
    fireEvent.click(screen.getByRole('button', { name: /ارسال دوبارهٔ کد/ }));
    expect(await screen.findByText('کد تأیید به‌تازگی ارسال شده است.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /ارسال دوبارهٔ کد/ })).toBeDisabled();
    expect(screen.getAllByText('۰۰:۲۰').length).toBeGreaterThan(0);
  });

  it('pasting a 6-digit Persian code is normalised and sent as Latin', async () => {
    const api = guest({ [OTP_REQ]: otpOk, [OTP_VERIFY]: () => ok() });
    await openLogin();
    await toCodeStep(api);
    const u = userEvent.setup();
    await u.click(screen.getByLabelText('کد تأیید'));
    await u.paste('۱۲۳۴۵۶');
    expect(screen.getByLabelText('کد تأیید')).toHaveValue('123456');
    await u.keyboard('{Enter}');
    await waitFor(() => expect(api.count(OTP_VERIFY)).toBe(1));
    expect(bodyOf(api, OTP_VERIFY)).toEqual({ mobile: MOBILE, purpose: 'login', code: '123456' });
    await waitFor(() => expect(loc()).toHaveTextContent('/panel'));
  });

  it('a short code is rejected inline without a request', async () => {
    const api = guest({ [OTP_REQ]: otpOk });
    await openLogin();
    await toCodeStep(api);
    fill('کد تأیید', '123');
    fireEvent.click(screen.getByRole('button', { name: 'ورود' }));
    expect(await screen.findByText('کد تأیید باید ۶ رقم باشد')).toBeInTheDocument();
    expect(api.count(OTP_VERIFY)).toBe(0);
  });

  it('a wrong code shows the server message and clears the code', async () => {
    const api = guest({ [OTP_REQ]: otpOk, [OTP_VERIFY]: () => err(401, 'AUTH_INVALID_OTP', 'کد تأیید نادرست است یا منقضی شده است.') });
    await openLogin();
    await toCodeStep(api);
    fill('کد تأیید', '111111');
    fireEvent.click(screen.getByRole('button', { name: 'ورود' }));
    expect(await screen.findByText('کد تأیید نادرست است یا منقضی شده است.')).toBeInTheDocument();
    expect(screen.getByLabelText('کد تأیید')).toHaveValue('');
  });

  it('OTP_LOCKED shows the message with a countdown that disables submit', async () => {
    const api = guest({ [OTP_REQ]: otpOk, [OTP_VERIFY]: () => err(429, 'OTP_LOCKED', 'تعداد تلاش‌های ناموفق بیش از حد مجاز است.', { 'retry-after': '60' }) });
    await openLogin();
    fakeClock();
    await toCodeStep(api);
    fill('کد تأیید', '111111');
    fireEvent.click(screen.getByRole('button', { name: 'ورود' }));
    expect(await screen.findByText(/بیش از حد مجاز/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'ورود' })).toBeDisabled();
    await advance(60_000);
    expect(screen.getByRole('button', { name: 'ورود' })).toBeEnabled();
  });

  it.each(['OTP_DAILY_LIMIT', 'OTP_IP_LIMIT', 'RATE_LIMITED'])('%s at the request step shows the server message and a countdown', async (code) => {
    guest({ [OTP_REQ]: () => err(429, code, `پیام ${code}`, { 'retry-after': '90' }) });
    await openLogin();
    fakeClock();
    showOtpTab();
    fill('شمارهٔ موبایل', MOBILE);
    fireEvent.click(screen.getByRole('button', { name: 'ارسال کد' }));
    expect(await screen.findByText(`پیام ${code}`)).toBeInTheDocument();
    expect(screen.getByText('۰۱:۳۰')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'ارسال کد' })).toBeDisabled();
    await advance(90_000);
    expect(screen.getByRole('button', { name: 'ارسال کد' })).toBeEnabled();
  });

  it('change number returns to step 1 and clears the code', async () => {
    const api = guest({ [OTP_REQ]: otpOk });
    await openLogin();
    await toCodeStep(api);
    fill('کد تأیید', '123456');
    fireEvent.click(screen.getByRole('button', { name: 'تغییر شماره' }));
    expect(screen.getByLabelText('شمارهٔ موبایل')).toBeInTheDocument();
    expect(screen.queryByLabelText('کد تأیید')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'ارسال کد' }));
    expect(await screen.findByLabelText('کد تأیید')).toHaveValue('');
  });

  it('an unregistered mobile gets the same 202 flow (no account hint in the UI)', async () => {
    const api = guest({ [OTP_REQ]: otpOk });
    await openLogin();
    await toCodeStep(api);
    expect(document.body.textContent).not.toMatch(/ثبت‌نام نکرده|حساب.*وجود ندارد|یافت نشد/);
  });

  it('offline on verify shows the offline message', async () => {
    const api = guest({ [OTP_REQ]: otpOk, [OTP_VERIFY]: () => Promise.reject(new TypeError('x')) });
    await openLogin();
    await toCodeStep(api);
    fill('کد تأیید', '123456');
    fireEvent.click(screen.getByRole('button', { name: 'ورود' }));
    expect(await screen.findByText('اتصال اینترنت برقرار نیست')).toBeInTheDocument();
    expect(loc()).toHaveTextContent('/login');
  });

  it('otp verify honours the status redirect (pending -> /status)', async () => {
    const api = guest({ [OTP_REQ]: otpOk, [OTP_VERIFY]: () => ok({ ...USER, status: 'pending_review' }) });
    await openLogin();
    await toCodeStep(api);
    fill('کد تأیید', '123456');
    fireEvent.click(screen.getByRole('button', { name: 'ورود' }));
    await waitFor(() => expect(loc()).toHaveTextContent('/status'));
  });
});

describe('tabs', () => {
  it('is an accessible tablist with roving tabindex; arrows follow the RTL visual direction', async () => {
    guest();
    await openLogin();
    const list = screen.getByRole('tablist');
    const [pwTab, otpTab] = within(list).getAllByRole('tab');
    expect(pwTab).toHaveAttribute('aria-selected', 'true');
    expect(pwTab).toHaveAttribute('tabindex', '0');
    expect(otpTab).toHaveAttribute('tabindex', '-1');
    expect(screen.getByRole('tabpanel')).toHaveAttribute('aria-labelledby', pwTab.id);
    pwTab.focus();
    fireEvent.keyDown(pwTab, { key: 'ArrowLeft' }); // RTL: left is "next"
    expect(otpTab).toHaveAttribute('aria-selected', 'true');
    expect(otpTab).toHaveFocus();
    expect(otpTab).toHaveAttribute('tabindex', '0');
    expect(pwTab).toHaveAttribute('tabindex', '-1');
    fireEvent.keyDown(otpTab, { key: 'ArrowRight' });
    expect(pwTab).toHaveAttribute('aria-selected', 'true');
    fireEvent.keyDown(pwTab, { key: 'End' });
    expect(otpTab).toHaveFocus();
    fireEvent.keyDown(otpTab, { key: 'Home' });
    expect(pwTab).toHaveFocus();
  });
});

describe('secrets hygiene', () => {
  it('password, code and national ID never reach storage, the URL or React Query keys', async () => {
    const client = new QueryClient();
    stubApi({
      ...loggedOut,
      ...settingsWith({}),
      [LOGIN]: () => err(401, 'AUTH_INVALID_CREDENTIALS', 'نادرست'),
      [OTP_REQ]: () => json(202, { expiresInSeconds: 120, resendAfterSeconds: 30 }),
      [OTP_VERIFY]: () => err(401, 'AUTH_INVALID_OTP', 'نادرست'),
    });
    renderApp('/login', client);
    await screen.findByLabelText('کد ملی');
    fillPasswordForm();
    fireEvent.click(submitButton());
    await screen.findByText('نادرست');
    showOtpTab();
    fill('شمارهٔ موبایل', MOBILE);
    fireEvent.click(screen.getByRole('button', { name: 'ارسال کد' }));
    await screen.findByLabelText('کد تأیید');
    fill('کد تأیید', '654321');
    fireEvent.click(screen.getByRole('button', { name: 'ورود' }));
    await waitFor(() => expect(screen.getAllByText('نادرست').length).toBeGreaterThan(0));

    const dump = JSON.stringify({
      local: { ...localStorage },
      session: { ...sessionStorage },
      url: window.location.href,
      router: loc().textContent,
      keys: client.getQueryCache().getAll().map((q) => q.queryKey),
    });
    for (const secret of [PASSWORD, '654321', NID]) expect(dump).not.toContain(secret);
  });

  it('after a successful login the query cache starts empty of the previous identity', async () => {
    const client = new QueryClient();
    client.setQueryData(['stale'], 1);
    guest({ [LOGIN]: () => ok() });
    renderApp('/login', client);
    await screen.findByLabelText('کد ملی');
    fillPasswordForm();
    fireEvent.click(submitButton());
    await waitFor(() => expect(loc()).toHaveTextContent('/panel'));
    expect(client.getQueryData(['stale'])).toBeUndefined();
  });
});
