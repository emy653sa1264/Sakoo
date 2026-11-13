import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { apiBase } from '@/api/client';
import { ADMIN, HEALTH, json, loggedOut, meAs, renderApp, stubApi, userOf } from '@/test-utils';
import { safeNext } from './safe-next';

const VALID_ID = '0013542419';
const PASSWORD = 'dummy-pass-123';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  localStorage.clear();
  sessionStorage.clear();
});

async function fillAndSubmit() {
  const u = userEvent.setup();
  await u.type(await screen.findByLabelText('کد ملی'), VALID_ID);
  await u.type(screen.getByLabelText('رمز عبور'), PASSWORD);
  await u.click(screen.getByRole('button', { name: 'ورود' }));
}


describe('next is sanitised when WRITTEN', () => {
  it('safeNext rejects encoded slashes and backslashes', () => {
    for (const bad of ['/%2f%2fx', '/%2F', '/%5cevil', '/a\\b']) expect(safeNext(bad)).toBe('/');
  });

  it('written next for /%2f%2fx is /', async () => {
    stubApi({ ...HEALTH, ...loggedOut });
    renderApp('/%2f%2fx');
    await waitFor(() => expect(screen.getByTestId('loc')).toHaveTextContent(/^\/login\?next=%2F$/));
  });
});

describe('strict response schemas', () => {
  it.each([
    ['{}', () => json(200, {})],
    ['null', () => json(200, null)],
    ['204', () => new Response(null, { status: 204 })],
    ['{user:{}}', () => json(200, { user: {} })],
    ['{user} (wrong shape for /me)', () => json(200, { user: ADMIN })],
  ])('/me answering %s is never authenticated (error state with retry)', async (_n, res) => {
    stubApi({ ...HEALTH, 'GET /api/auth/me': res });
    renderApp('/');
    expect(await screen.findByRole('button', { name: 'تلاش دوباره' })).toBeInTheDocument();
    expect(screen.queryByText(/خوش آمدید/)).not.toBeInTheDocument();
  });

  it.each([
    ['{}', () => json(200, {})],
    ['null', () => json(200, null)],
    ['204', () => new Response(null, { status: 204 })],
    ['{user:{}}', () => json(200, { user: {} })],
    ['bare user (wrong shape for login)', () => json(200, ADMIN)],
  ])('login answering %s is never authenticated and shows a generic error', async (_n, res) => {
    stubApi({ ...HEALTH, ...loggedOut, 'POST /api/auth/login': res });
    renderApp('/login');
    await fillAndSubmit();
    expect(await screen.findByText('خطایی رخ داد؛ لطفاً دوباره تلاش کنید')).toBeInTheDocument();
    expect(screen.queryByText(/خوش آمدید/)).not.toBeInTheDocument();
    expect(screen.getByTestId('loc')).toHaveTextContent('/login');
  });

  it('unknown role is treated as non-staff', async () => {
    stubApi({ ...HEALTH, ...meAs(userOf('wizard')) });
    renderApp('/');
    expect(await screen.findByText('دسترسی ندارید')).toBeInTheDocument();
  });
});

describe('session edge cases', () => {
  it('a late 401 from the initial /me does not clear a user who logged in meanwhile', async () => {
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    stubApi({
      ...HEALTH,
      'GET /api/auth/me': async () => (await gate, json(401, { code: 'UNAUTHENTICATED', message: 'x' })),
      'POST /api/auth/login': () => json(200, { user: ADMIN }),
    });
    renderApp('/login');
    await fillAndSubmit();
    await screen.findByText(/خوش آمدید/);
    release();
    await new Promise((r) => setTimeout(r, 50));
    expect(screen.getByText(/خوش آمدید/)).toBeInTheDocument();
  });

  it('an already logged-in user visiting /login is sent to / (no loop)', async () => {
    stubApi({ ...HEALTH, ...meAs(ADMIN) });
    renderApp('/login');
    expect(await screen.findByText(/خوش آمدید/)).toBeInTheDocument();
    expect(screen.getByTestId('loc')).toHaveTextContent(/^\/$/);
  });

  it('unknown routes show a real NotFound page with a link home', async () => {
    stubApi({ ...HEALTH, ...meAs(ADMIN) });
    renderApp('/nope');
    expect(await screen.findByText('صفحه‌ای که دنبالش هستید وجود ندارد')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'بازگشت به داشبورد' })).toHaveAttribute('href', '/');
    expect(screen.queryByText(/به‌زودی/)).not.toBeInTheDocument();
  });

  it('after login: no token or national ID in storage keys/values or document.cookie', async () => {
    stubApi({ ...HEALTH, ...loggedOut, 'POST /api/auth/login': () => json(200, { user: ADMIN }) });
    renderApp('/login');
    await fillAndSubmit();
    await screen.findByText(/خوش آمدید/);
    expect(localStorage.length).toBe(0);
    expect(sessionStorage.length).toBe(0);
    expect(document.cookie).not.toMatch(/token|jwt|session|access|refresh/i);
    expect(document.cookie).not.toContain(VALID_ID);
  });

  it('users_admin may open /settings in the UI', async () => {
    stubApi({ ...HEALTH, ...meAs(userOf('users_admin')) });
    renderApp('/settings');
    expect(await screen.findByRole('heading', { name: 'تنظیمات' })).toBeInTheDocument();
  });
});

describe('api base', () => {
  it('honours VITE_API_URL only in DEV; production is always same-origin', () => {
    expect(apiBase({ DEV: true, VITE_API_URL: 'http://x' })).toBe('http://x');
    expect(apiBase({ DEV: true })).toBe('');
    expect(apiBase({ DEV: false, VITE_API_URL: 'http://evil' })).toBe('');
  });
});

describe('focus visibility (Tailwind v4: the none/hidden outline utilities remove the outline style)', () => {
  // Built dynamically so Tailwind's source scan does not emit the forbidden utilities into the CSS.
  const FORBIDDEN = [['outline', 'none'].join('-'), ['outline', 'hidden'].join('-')];
  const walk = (d: string): string[] =>
    readdirSync(d, { withFileTypes: true }).flatMap((e) =>
      e.isDirectory() ? walk(join(d, e.name)) : /\.tsx$/.test(e.name) && !/\.test\./.test(e.name) ? [join(d, e.name)] : [],
    );
  const src = join(import.meta.dirname, '../..');
  it('no source file uses the none/hidden outline utilities (they set --tw-outline-style:none, which focus-visible:outline-2 inherits)', () => {
    const re = new RegExp(String.raw`(?<![\w-])(${FORBIDDEN.join('|')})`);
    const hits = walk(src).filter((f) => re.test(readFileSync(f, 'utf8')));
    expect(hits).toEqual([]);
  });
  it.each(['components/ui/input.tsx', 'components/ui/button.tsx', 'app/layout.tsx', 'app/router.tsx'])('%s defines a visible focus-visible outline', (f) => {
    const t = readFileSync(join(src, f), 'utf8');
    expect(t).toMatch(/focus-visible:outline-solid/);
    expect(t).toMatch(/focus-visible:outline-2/);
    expect(t).toMatch(/focus-visible:outline-primary/);
    expect(t).toMatch(/focus-visible:outline-offset-2/);
  });
});
