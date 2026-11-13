import { act, cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { json, loggedOut, renderApp, settingsWith, stubApi, type Handler } from '@/test-utils';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.useRealTimers();
  sessionStorage.clear();
});

const OTP_REQ = 'POST /api/auth/otp/request';
const OTP_VERIFY = 'POST /api/auth/otp/verify';
const otpOk = () => json(202, { expiresInSeconds: 120, resendAfterSeconds: 30 });
const err = (status: number, code: string, message: string, headers: Record<string, string> = {}) => json(status, { code, message }, headers);
const guest = (routes: Record<string, Handler> = {}) => stubApi({ ...loggedOut, ...settingsWith({}), ...routes });
const fill = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
const advance = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });
const fakeClock = () => vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'Date'] });
const resendBtn = () => screen.getByRole('button', { name: /ارسال دوبارهٔ کد/ });

async function toCodeStep(mobile = '09123456789') {
  renderApp('/login');
  await screen.findByLabelText('کد ملی');
  fakeClock();
  fireEvent.click(screen.getByRole('tab', { name: /موبایل/ }));
  fill('شمارهٔ موبایل', mobile);
  fireEvent.click(screen.getByRole('button', { name: 'ارسال کد' }));
  await screen.findByLabelText('کد تأیید');
}

describe('otp resend hardening', () => {
  it('resend stays disabled while an OTP_LOCKED countdown runs, even after the resend cooldown elapsed', async () => {
    const api = guest({ [OTP_REQ]: otpOk, [OTP_VERIFY]: () => err(429, 'OTP_LOCKED', 'قفل شد', { 'retry-after': '120' }) });
    await toCodeStep();
    await advance(30_000);
    expect(resendBtn()).toBeEnabled();
    fill('کد تأیید', '111111');
    fireEvent.click(screen.getByRole('button', { name: 'ورود' }));
    await screen.findByText('قفل شد');
    expect(resendBtn()).toBeDisabled();
    fireEvent.click(resendBtn());
    expect(api.count(OTP_REQ)).toBe(1);
    await advance(119_000);
    expect(resendBtn()).toBeDisabled();
    await advance(1_000);
    expect(resendBtn()).toBeEnabled();
  });

  it('a double-click on resend sends one request', async () => {
    const api = guest({ [OTP_REQ]: otpOk });
    await toCodeStep();
    await advance(30_000);
    fireEvent.click(resendBtn());
    fireEvent.click(resendBtn());
    await waitFor(() => expect(api.count(OTP_REQ)).toBe(2));
    expect(api.count(OTP_REQ)).toBe(2);
  });

  it.each<Record<string, string>>([{ 'retry-after': '3600' }, {}])('OTP_DAILY_LIMIT at the resend step keeps resend disabled (%j)', async (headers) => {
    guest({ [OTP_REQ]: (_c, n) => (n === 1 ? otpOk() : err(429, 'OTP_DAILY_LIMIT', 'سقف روزانه', headers)) });
    await toCodeStep();
    await advance(30_000);
    fireEvent.click(resendBtn());
    expect(await screen.findByText('سقف روزانه')).toBeInTheDocument();
    expect(resendBtn()).toBeDisabled();
    await advance(24 * 3600 * 1000 + 5000);
    expect(resendBtn()).toBeDisabled();
  });

  it('an absurd Retry-After is clamped to 24 hours', async () => {
    guest({ [OTP_REQ]: () => err(429, 'RATE_LIMITED', 'کند', { 'retry-after': '999999999' }) });
    renderApp('/login');
    await screen.findByLabelText('کد ملی');
    fakeClock();
    fireEvent.click(screen.getByRole('tab', { name: /موبایل/ }));
    fill('شمارهٔ موبایل', '09123456789');
    fireEvent.click(screen.getByRole('button', { name: 'ارسال کد' }));
    await screen.findByText('کند');
    expect(screen.getByText('۱۴۴۰:۰۰')).toBeInTheDocument();
  });
});

describe('timers', () => {
  it('are cleaned on unmount', async () => {
    guest({ [OTP_REQ]: otpOk });
    const view = (await toCodeStep(), null);
    void view;
    expect(vi.getTimerCount()).toBeGreaterThan(0);
    cleanup();
    expect(vi.getTimerCount()).toBe(0);
  });

  it('a tab switch neither duplicates nor drops the countdown', async () => {
    guest({ [OTP_REQ]: otpOk });
    await toCodeStep();
    const before = vi.getTimerCount();
    fireEvent.click(screen.getByRole('tab', { name: /کد ملی/ }));
    fireEvent.click(screen.getByRole('tab', { name: /موبایل/ }));
    expect(vi.getTimerCount()).toBe(before);
    await advance(10_000);
    expect(resendBtn()).toHaveTextContent('۰۰:۲۰');
  });
});

describe('focus management', () => {
  it('invalid mobile focuses the mobile field', async () => {
    guest();
    renderApp('/login');
    await screen.findByLabelText('کد ملی');
    fireEvent.click(screen.getByRole('tab', { name: /موبایل/ }));
    fill('شمارهٔ موبایل', '12');
    fireEvent.click(screen.getByRole('button', { name: 'ارسال کد' }));
    await screen.findByText('شمارهٔ موبایل معتبر نیست');
    expect(screen.getByLabelText('شمارهٔ موبایل')).toHaveFocus();
  });

  it('invalid national ID focuses it; a server error focuses the error summary', async () => {
    guest({ 'POST /api/auth/login': () => err(401, 'INVALID_CREDENTIALS', 'اطلاعات نادرست است') });
    renderApp('/login');
    await screen.findByLabelText('کد ملی');
    fill('رمز عبور', 'x');
    fireEvent.click(screen.getByRole('button', { name: /^ورود$/ }));
    await screen.findByText('کد ملی معتبر نیست');
    expect(screen.getByLabelText('کد ملی')).toHaveFocus();
    fill('کد ملی', '0499370899');
    fireEvent.click(screen.getByRole('button', { name: /^ورود$/ }));
    const alert = await screen.findByText('اطلاعات نادرست است');
    await waitFor(() => expect(alert).toHaveFocus());
  });
});

describe('no account hint', () => {
  it('rendering the code step for a registered and an unknown mobile is byte-identical apart from the typed number', async () => {
    const REGISTERED = '09120000001';
    const UNKNOWN = '09350000002';
    const run = async (mobile: string) => {
      // The "registered" server leaks extra account fields and headers; the UI must ignore all of it.
      guest({
        [OTP_REQ]: (c) =>
          c.body?.includes(REGISTERED)
            ? json(202, { expiresInSeconds: 120, resendAfterSeconds: 30, accountExists: true, userId: 'u9', firstName: 'علی' }, { 'x-account': 'yes' })
            : json(202, { expiresInSeconds: 120, resendAfterSeconds: 30 }),
      });
      await toCodeStep(mobile);
      const html = document.body.innerHTML.replaceAll(mobile.replace(/[0-9]/g, (d) => '۰۱۲۳۴۵۶۷۸۹'[Number(d)]), 'MOBILE').replaceAll(mobile, 'MOBILE');
      cleanup();
      vi.unstubAllGlobals();
      vi.useRealTimers();
      return html;
    };
    const a = await run(REGISTERED);
    const b = await run(UNKNOWN);
    expect(a).toContain('MOBILE');
    expect(a).toBe(b);
    expect(a).not.toMatch(/علی|accountExists|u9/);
  });
});
