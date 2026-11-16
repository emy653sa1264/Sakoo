import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { apiError, fakeAuth, me, mockFetch, renderPage } from '@/test/render';
import { SignupFlow } from './SignupFlow';

afterEach(() => vi.unstubAllGlobals());

describe('SignupFlow', () => {
  it('mobile → code → password creates the account and accepts the session', async () => {
    const session = { accessToken: 't', user: me() };
    const fetch = mockFetch({
      'POST /auth/otp/request': () => undefined,
      'POST /auth/otp/verify': () => ({ signupToken: 'st' }),
      'POST /auth/register': () => session,
    });
    const auth = fakeAuth();
    renderPage(<SignupFlow />, { path: '/register', auth });

    await userEvent.type(screen.getByLabelText('شمارهٔ موبایل'), '09121234567');
    await userEvent.click(screen.getByRole('button', { name: 'دریافت کد تأیید' }));
    await userEvent.type(await screen.findByLabelText('کد تأیید'), '123456');
    await userEvent.click(screen.getByRole('button', { name: 'تأیید شماره' }));

    await userEvent.type(await screen.findByLabelText('رمز عبور'), 'short');
    await userEvent.type(screen.getByLabelText('تکرار رمز عبور'), 'other');
    await userEvent.click(screen.getByRole('button', { name: 'ساخت حساب' }));
    expect(screen.getByText('رمز عبور حداقل ۸ کاراکتر است.')).toBeInTheDocument();
    expect(screen.getByText('تکرار رمز عبور یکسان نیست.')).toBeInTheDocument();

    await userEvent.clear(screen.getByLabelText('رمز عبور'));
    await userEvent.clear(screen.getByLabelText('تکرار رمز عبور'));
    await userEvent.type(screen.getByLabelText('رمز عبور'), 'secret123');
    await userEvent.type(screen.getByLabelText('تکرار رمز عبور'), 'secret123');
    await userEvent.click(screen.getByRole('button', { name: 'ساخت حساب' }));

    await waitFor(() => expect(auth.acceptSession).toHaveBeenCalledWith(session));
    const bodies = fetch.mock.calls.map((c) => JSON.parse(String(c[1]?.body)));
    expect(bodies).toEqual([
      { mobile: '09121234567', purpose: 'signup' },
      { mobile: '09121234567', purpose: 'signup', code: '123456' },
      { signupToken: 'st', password: 'secret123' },
    ]);
  });

  it('tells a registered number to log in instead', async () => {
    mockFetch({
      'POST /auth/otp/request': () => undefined,
      'POST /auth/otp/verify': () => apiError(409, 'MOBILE_TAKEN', 'این شماره قبلاً ثبت شده است. وارد شوید.'),
    });
    renderPage(<SignupFlow />, { path: '/register' });
    await userEvent.type(screen.getByLabelText('شمارهٔ موبایل'), '09121234567');
    await userEvent.click(screen.getByRole('button', { name: 'دریافت کد تأیید' }));
    await userEvent.type(await screen.findByLabelText('کد تأیید'), '123456');
    await userEvent.click(screen.getByRole('button', { name: 'تأیید شماره' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('این شماره قبلاً ثبت شده است. وارد شوید.');
    expect(screen.getByRole('link', { name: 'ورود به حساب' })).toHaveAttribute('href', '/login?next=%2Fregister');
  });
});
