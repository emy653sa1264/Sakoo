import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ApiError } from '@/lib/api';
import { fakeAuth, me, mockFetch, renderPage } from '@/test/render';
import { LoginPage } from './LoginPage';

afterEach(() => vi.unstubAllGlobals());

describe('LoginPage — password', () => {
  it('validates the mobile and password before calling the api', async () => {
    const auth = fakeAuth();
    renderPage(<LoginPage />, { path: '/login', auth });
    await userEvent.type(screen.getByLabelText('شمارهٔ موبایل'), '0912');
    await userEvent.click(screen.getByRole('button', { name: 'ورود' }));
    expect(await screen.findByText('شماره موبایل باید ۱۱ رقم باشد و با ۰۹ شروع شود.')).toBeInTheDocument();
    expect(screen.getByText('رمز عبور را وارد کنید.')).toBeInTheDocument();
    expect(auth.login).not.toHaveBeenCalled();
  });

  it('normalizes a persian-digit mobile, logs in and goes to ?next', async () => {
    const auth = fakeAuth({ login: vi.fn(async () => me({ roles: [{ role: 'coach', status: 'approved' }] })) });
    renderPage(<LoginPage />, { path: '/login?next=%2Fcoach%2Fclasses', pattern: '/login', auth });
    await userEvent.type(screen.getByLabelText('شمارهٔ موبایل'), '۰۹۱۲ ۱۲۳ ۴۵۶۷');
    await userEvent.type(screen.getByLabelText('رمز عبور'), 'secret123');
    await userEvent.click(screen.getByRole('button', { name: 'ورود' }));
    await waitFor(() => expect(auth.login).toHaveBeenCalledWith('09121234567', 'secret123'));
    expect(await screen.findByTestId('where')).toHaveTextContent('/coach/classes');
  });

  it('shows the server error', async () => {
    const auth = fakeAuth({
      login: vi.fn(() => Promise.reject(new ApiError(401, 'INVALID_CREDENTIALS', 'شماره یا رمز عبور اشتباه است.'))),
    });
    renderPage(<LoginPage />, { path: '/login', auth });
    await userEvent.type(screen.getByLabelText('شمارهٔ موبایل'), '09121234567');
    await userEvent.type(screen.getByLabelText('رمز عبور'), 'x');
    await userEvent.click(screen.getByRole('button', { name: 'ورود' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('شماره یا رمز عبور اشتباه است.');
  });

  it('toggles password visibility', async () => {
    renderPage(<LoginPage />, { path: '/login' });
    const input = screen.getByLabelText('رمز عبور');
    expect(input).toHaveAttribute('type', 'password');
    await userEvent.click(screen.getByRole('button', { name: 'نمایش رمز عبور' }));
    expect(input).toHaveAttribute('type', 'text');
  });
});

describe('LoginPage — OTP', () => {
  it('requests a login code, then verifies it', async () => {
    const fetch = mockFetch({ 'POST /auth/otp/request': () => undefined });
    const auth = fakeAuth({ loginWithOtp: vi.fn(async () => me()) });
    renderPage(<LoginPage />, { path: '/login', auth });
    await userEvent.click(screen.getByRole('button', { name: 'ورود با رمز یکبار مصرف' }));
    await userEvent.type(screen.getByLabelText('شمارهٔ موبایل'), '09121234567');
    await userEvent.click(screen.getByRole('button', { name: 'ارسال کد' }));
    await waitFor(() => expect(fetch).toHaveBeenCalled());
    expect(JSON.parse(String(fetch.mock.calls[0][1]?.body))).toEqual({ mobile: '09121234567', purpose: 'login' });
    expect(await screen.findByText(/کد ۶ رقمی به/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /ارسال دوباره/ })).toBeDisabled();

    await userEvent.click(screen.getByRole('button', { name: 'ورود' }));
    expect(screen.getByText('کد ۶ رقمی را کامل وارد کنید.')).toBeInTheDocument();

    await userEvent.type(screen.getByLabelText('کد تأیید'), '۱۲۳۴۵۶');
    await userEvent.click(screen.getByRole('button', { name: 'ورود' }));
    await waitFor(() => expect(auth.loginWithOtp).toHaveBeenCalledWith('09121234567', '123456'));
  });

  it('"forgot password" switches to OTP login', async () => {
    renderPage(<LoginPage />, { path: '/login' });
    await userEvent.click(screen.getByRole('button', { name: 'رمز را فراموش کرده‌ام' }));
    expect(screen.getByRole('button', { name: 'ارسال کد' })).toBeInTheDocument();
  });
});

describe('LoginPage — «ورود به‌عنوان»', () => {
  beforeEach(() => localStorage.clear());
  const signIn = async () => {
    await userEvent.type(screen.getByLabelText('شمارهٔ موبایل'), '09121234567');
    await userEvent.type(screen.getByLabelText('رمز عبور'), 'secret123');
    await userEvent.click(screen.getByRole('button', { name: 'ورود' }));
  };

  it('shows all five roles and enters as the chosen one, switching the active role', async () => {
    const user = me({ roles: [{ role: 'coach', status: 'approved' }, { role: 'parent', status: 'approved' }], activeRole: 'coach' });
    const setActiveRole = vi.fn(async () => ({ ...user, activeRole: 'parent' as const }));
    const auth = fakeAuth({ login: vi.fn(async () => user), setActiveRole });
    renderPage(<LoginPage />, { path: '/login', auth });
    const group = screen.getByRole('radiogroup', { name: 'ورود به‌عنوان' });
    for (const r of ['مربی', 'هنرجو', 'والدین', 'مدیر باشگاه', 'اشخاص حقوقی']) expect(within(group).getByRole('radio', { name: r })).toBeInTheDocument();
    await userEvent.click(within(group).getByRole('radio', { name: 'والدین' }));
    await signIn();
    expect(await screen.findByTestId('where')).toHaveTextContent('/parent');
    expect(setActiveRole).toHaveBeenCalledWith('parent');
    expect(localStorage.getItem('seko.loginRole')).toBe('parent');
  });

  it('remembers the last role chosen on this browser', () => {
    localStorage.setItem('seko.loginRole', 'student');
    renderPage(<LoginPage />, { path: '/login' });
    expect(screen.getByRole('radio', { name: 'هنرجو' })).toBeChecked();
  });

  it('an account without the chosen role goes to its usual home', async () => {
    const auth = fakeAuth({ login: vi.fn(async () => me({ roles: [{ role: 'coach', status: 'approved' }], activeRole: 'coach' })) });
    renderPage(<LoginPage />, { path: '/login', auth });
    await userEvent.click(screen.getByRole('radio', { name: 'هنرجو' }));
    await signIn();
    expect(await screen.findByTestId('where')).toHaveTextContent('/coach');
  });

  it('a role still under review goes to the registration status page', async () => {
    const auth = fakeAuth({ login: vi.fn(async () => me({ roles: [{ role: 'coach', status: 'approved' }, { role: 'student', status: 'pending' }] })) });
    renderPage(<LoginPage />, { path: '/login', auth });
    await userEvent.click(screen.getByRole('radio', { name: 'هنرجو' }));
    await signIn();
    expect(await screen.findByTestId('where')).toHaveTextContent('/register/status');
  });
});
