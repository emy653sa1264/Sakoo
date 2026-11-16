import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { fakeAuth, me, mockFetch, renderPage } from '@/test/render';
import { RegisterPage } from './RegisterPage';

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
});
afterEach(() => vi.unstubAllGlobals());

describe('RegisterPage (board 03: role first)', () => {
  it('a visitor sees all six roles, including والدین, before creating an account', () => {
    renderPage(<RegisterPage />, { path: '/register' });
    expect(screen.getByRole('heading', { name: 'با چه نقشی وارد می‌شوید؟' })).toBeInTheDocument();
    for (const role of ['مربی', 'هنرجو', 'والدین', 'مدیر باشگاه', 'اشخاص حقوقی', 'فروشنده']) {
      expect(screen.getByRole('radio', { name: new RegExp(`^${role}`) })).toBeInTheDocument();
    }
    expect(screen.queryByLabelText('شمارهٔ موبایل')).not.toBeInTheDocument();
  });

  it('picking a role continues to account creation for that role, and «بازگشت» returns to the roles', async () => {
    const u = userEvent.setup();
    renderPage(<RegisterPage />, { path: '/register' });
    await u.click(screen.getByRole('radio', { name: /والدین/ }));
    await u.click(screen.getByRole('button', { name: 'ادامه به‌عنوان والدین' }));
    expect(screen.getByText('ساخت حساب والدین')).toBeInTheDocument();
    expect(screen.getByLabelText('شمارهٔ موبایل')).toBeInTheDocument();
    await u.click(screen.getByRole('button', { name: 'بازگشت' }));
    expect(screen.getByRole('heading', { name: 'با چه نقشی وارد می‌شوید؟' })).toBeInTheDocument();
  });

  it('a signed-in user arriving with ?role= starts on that role’s form, not the role step', async () => {
    mockFetch({ 'GET /reference/provinces': () => [], 'GET /reference/disciplines': () => [] });
    renderPage(<RegisterPage />, { path: '/register?role=parent', auth: fakeAuth({ user: me() }) });
    expect(await screen.findByText('ثبت‌نام والدین')).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'با چه نقشی وارد می‌شوید؟' })).not.toBeInTheDocument();
  });
});
