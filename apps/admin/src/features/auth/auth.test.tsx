import { act, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { apiClient } from '@/api/client';
import { ADMIN, HEALTH, json, loggedOut, meAs, renderApp, stubApi, userOf } from '@/test-utils';

const VALID_ID = '0013542419';
const PASSWORD = 'dummy-pass-123';
const LOGIN_ERR = { code: 'INVALID_CREDENTIALS', message: 'کد ملی یا رمز عبور نادرست است' };

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  localStorage.clear();
  sessionStorage.clear();
});

async function fillAndSubmit(id: string, pw: string) {
  const u = userEvent.setup();
  await u.type(await screen.findByLabelText('کد ملی'), id);
  await u.type(screen.getByLabelText('رمز عبور'), pw);
  await u.click(screen.getByRole('button', { name: 'ورود' }));
}

describe('login', () => {
  it('success stores the user in memory, sends headers, and navigates', async () => {
    const api = stubApi({ ...HEALTH, ...loggedOut, 'POST /api/auth/login': () => json(200, { user: ADMIN }) });
    renderApp('/login');
    await fillAndSubmit('۰۰۱۳۵۴۲۴۱۹', PASSWORD); // Persian digits are normalised
    expect(await screen.findByText(/خوش آمدید، علی رضایی/)).toBeInTheDocument();
    expect(screen.getByTestId('loc')).toHaveTextContent(/^\/$/);
    const login = api.calls.find((c) => c.path === '/api/auth/login')!;
    expect(JSON.parse(login.body!)).toEqual({ nationalId: VALID_ID, password: PASSWORD });
    expect(login.headers.get('x-sakko-client')).toBe('web');
    expect(login.headers.get('x-requested-with')).toBe('sakko-web');
  });

  it('failure shows the Persian server message', async () => {
    stubApi({ ...HEALTH, ...loggedOut, 'POST /api/auth/login': () => json(401, LOGIN_ERR) });
    renderApp('/login');
    await fillAndSubmit(VALID_ID, PASSWORD);
    expect(await screen.findByText(LOGIN_ERR.message)).toBeInTheDocument();
    expect(screen.getByTestId('loc')).toHaveTextContent('/login');
  });

  it('503 shows the unavailable message', async () => {
    stubApi({ ...HEALTH, ...loggedOut, 'POST /api/auth/login': () => json(503, { code: 'X', message: 'english internals' }) });
    renderApp('/login');
    await fillAndSubmit(VALID_ID, PASSWORD);
    expect(await screen.findByText('سرویس موقتاً در دسترس نیست')).toBeInTheDocument();
  });

  it('invalid national ID: inline error and ZERO login fetches', async () => {
    const api = stubApi({ ...HEALTH, ...loggedOut });
    renderApp('/login');
    await screen.findByLabelText('کد ملی');
    await fillAndSubmit('1234567890', PASSWORD);
    expect(await screen.findByText('کد ملی معتبر نیست')).toBeInTheDocument();
    expect(api.calls.some((c) => c.path === '/api/auth/login')).toBe(false);
  });

  it('submit is disabled while pending; password never in the URL; autocomplete attributes', async () => {
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    stubApi({ ...HEALTH, ...loggedOut, 'POST /api/auth/login': async () => (await gate, json(200, { user: ADMIN })) });
    renderApp('/login');
    expect(await screen.findByLabelText('کد ملی')).toHaveAttribute('autocomplete', 'username');
    expect(screen.getByLabelText('رمز عبور')).toHaveAttribute('autocomplete', 'current-password');
    expect(screen.getByLabelText('رمز عبور')).toHaveAttribute('type', 'password');
    await fillAndSubmit(VALID_ID, PASSWORD);
    expect(await screen.findByRole('button', { name: 'در حال ورود…' })).toBeDisabled();
    expect(screen.getByTestId('loc').textContent).not.toContain(PASSWORD);
    release();
    await screen.findByText(/خوش آمدید/);
  });

  it('no token or national ID reaches web storage', async () => {
    const setItem = vi.spyOn(Storage.prototype, 'setItem');
    stubApi({ ...HEALTH, ...loggedOut, 'POST /api/auth/login': () => json(200, { user: ADMIN }) });
    renderApp('/login');
    await fillAndSubmit(VALID_ID, PASSWORD);
    await screen.findByText(/خوش آمدید/);
    expect(setItem).not.toHaveBeenCalled();
    expect(localStorage.length + sessionStorage.length).toBe(0);
  });
});

describe('redirects', () => {
  it('unauthenticated /users goes to /login with next', async () => {
    stubApi({ ...HEALTH, ...loggedOut });
    renderApp('/users');
    await waitFor(() => expect(screen.getByTestId('loc')).toHaveTextContent('/login?next=%2Fusers'));
    expect(await screen.findByLabelText('کد ملی')).toBeInTheDocument();
  });

  it('after login follows a safe next', async () => {
    stubApi({ ...HEALTH, ...loggedOut, 'POST /api/auth/login': () => json(200, { user: ADMIN }) });
    renderApp('/login?next=%2Fusers');
    await fillAndSubmit(VALID_ID, PASSWORD);
    await waitFor(() => expect(screen.getByTestId('loc')).toHaveTextContent(/^\/users$/));
  });

  it.each(['//evil.com', 'https://evil.com', '/\\evil', 'javascript:alert(1)', '/\\/evil.com', '///evil.com'])(
    'open-redirect next %s is ignored',
    async (bad) => {
      stubApi({ ...HEALTH, ...loggedOut, 'POST /api/auth/login': () => json(200, { user: ADMIN }) });
      renderApp(`/login?next=${encodeURIComponent(bad)}`);
      await fillAndSubmit(VALID_ID, PASSWORD);
      await screen.findByText(/خوش آمدید/);
      expect(screen.getByTestId('loc')).toHaveTextContent(/^\/$/);
    },
  );

});

describe('session', () => {
  it('restore 401 shows the login page, not an error screen', async () => {
    stubApi({ ...HEALTH, ...loggedOut });
    renderApp('/');
    expect(await screen.findByLabelText('کد ملی')).toBeInTheDocument();
    expect(screen.queryByText('خطایی رخ داد')).not.toBeInTheDocument();
  });

  it('restore 5xx shows ErrorState with retry', async () => {
    let n = 0;
    stubApi({ ...HEALTH, 'GET /api/auth/me': () => (++n === 1 ? json(500, { code: 'X', message: 'x' }) : json(200, ADMIN)) });
    renderApp('/');
    const u = userEvent.setup();
    await u.click(await screen.findByRole('button', { name: 'تلاش دوباره' }));
    expect(await screen.findByText(/خوش آمدید/)).toBeInTheDocument();
  });

  it('logout calls the API, clears the user and shows login', async () => {
    const api = stubApi({ ...HEALTH, ...meAs(ADMIN), 'POST /api/auth/logout': () => new Response(null, { status: 204 }) });
    renderApp('/');
    const u = userEvent.setup();
    await u.click(await screen.findByRole('button', { name: 'خروج' }));
    expect(await screen.findByLabelText('کد ملی')).toBeInTheDocument();
    expect(api.count('POST /api/auth/logout')).toBe(1);
    expect(screen.getByTestId('loc')).toHaveTextContent('/login');
  });

  it('logout keeps the session and shows the offline error on a network failure', async () => {
    stubApi({ ...HEALTH, ...meAs(ADMIN), 'POST /api/auth/logout': () => Promise.reject(new TypeError('offline')) });
    renderApp('/');
    const u = userEvent.setup();
    await u.click(await screen.findByRole('button', { name: 'خروج' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('اتصال اینترنت برقرار نیست');
    expect(screen.getByRole('button', { name: 'خروج' })).toBeInTheDocument();
    expect(screen.getByTestId('loc')).toHaveTextContent('/');
    expect(screen.queryByLabelText('کد ملی')).not.toBeInTheDocument();
  });

  it('a 5xx logout offers a local-only logout that clears the session', async () => {
    stubApi({ ...HEALTH, ...meAs(ADMIN), 'POST /api/auth/logout': () => json(500, { code: 'INTERNAL', message: 'خطای سرور' }) });
    renderApp('/');
    const u = userEvent.setup();
    await u.click(await screen.findByRole('button', { name: 'خروج' }));
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('خطای سرور');
    expect(alert).toHaveTextContent('نشست روی سرور تا انقضا معتبر می‌ماند');
    await u.click(screen.getByRole('button', { name: 'خروج فقط از این دستگاه' }));
    expect(await screen.findByLabelText('کد ملی')).toBeInTheDocument();
    expect(screen.getByTestId('loc')).toHaveTextContent('/login');
  });

  it('logout answered 401 clears the local session', async () => {
    stubApi({ ...HEALTH, ...meAs(ADMIN), 'POST /api/auth/logout': () => json(401, { code: 'UNAUTHENTICATED', message: 'x' }) });
    renderApp('/');
    const u = userEvent.setup();
    await u.click(await screen.findByRole('button', { name: 'خروج' }));
    expect(await screen.findByLabelText('کد ملی')).toBeInTheDocument();
  });

  it('a 401 on a data call triggers exactly one refresh and then succeeds', async () => {
    const api = stubApi({
      ...HEALTH,
      ...meAs(ADMIN),
      'GET /api/admin/users': (_c, n) => (n === 1 ? json(401, { code: 'TOKEN_EXPIRED', message: 'x' }) : json(200, { items: [] })),
      'POST /api/auth/refresh': () => json(200, {}),
    });
    renderApp('/');
    await screen.findByText(/خوش آمدید/);
    await expect(apiClient.request('GET', '/api/admin/users')).resolves.toEqual({ items: [] });
    expect(api.count('POST /api/auth/refresh')).toBe(1);
    expect(api.count('GET /api/admin/users')).toBe(2);
  });

  it('refresh rejected (401) clears the user and sends them to /login with next', async () => {
    stubApi({
      ...HEALTH,
      ...meAs(ADMIN),
      'GET /api/admin/users': () => json(401, { code: 'TOKEN_EXPIRED', message: 'x' }),
      'POST /api/auth/refresh': () => json(401, { code: 'UNAUTHENTICATED', message: 'x' }),
    });
    renderApp('/users');
    await screen.findByRole('heading', { name: 'کاربران' });
    await act(async () => {
      await apiClient.request('GET', '/api/admin/users').catch(() => {});
    });
    expect(await screen.findByLabelText('کد ملی')).toBeInTheDocument();
    expect(screen.getByTestId('loc')).toHaveTextContent('/login?next=%2Fusers');
  });
});

describe('admin-only', () => {
  it.each(['student', 'trainer', 'club_manager', 'organization', 'referee'])('end-user role %s sees Forbidden everywhere', async (role) => {
    stubApi({ ...HEALTH, ...meAs(userOf(role)) });
    for (const path of ['/', '/users', '/settings']) {
      const { unmount } = renderApp(path);
      expect(await screen.findByText('دسترسی ندارید')).toBeInTheDocument();
      expect(screen.queryByRole('navigation', { name: 'منوی اصلی' })).not.toBeInTheDocument();
      unmount();
    }
  });
});
