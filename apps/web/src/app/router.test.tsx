import { cleanup, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { json, loggedOut, meAs, renderApp, settingsWith, stubApi, userOf } from '@/test-utils';
import { PUBLIC_SHELL_ROUTES } from '@/features/pwa/offline-routes';
import { STAFF_ROLES } from './nav';

afterEach(cleanup);

describe('pages not built yet', () => {
  it.each([
    ['/coaches', 'مربیان', '۲'],
    ['/clubs', 'باشگاه‌ها', '۳'],
    ['/certificates', 'استعلام احکام', '۳'],
    ['/club180', 'کلوب ۱۸۰تایی‌ها', '۳'],
    ['/shop', 'فروشگاه', '۴'],
    ['/about', 'دربارهٔ ما', '۱'],
    ['/contact', 'ارتباط با ما', '۵'],
  ])('%s is a ComingSoon naming the feature and the phase', async (path, feature, phase) => {
    stubApi({ ...loggedOut, ...settingsWith({}) });
    renderApp(path);
    const main = await screen.findByRole('main');
    expect(within(main).getByRole('heading', { level: 1, name: feature })).toBeInTheDocument();
    expect(main).toHaveTextContent(`در فاز ${phase} راه‌اندازی می‌شود`);
  });

  it('unknown paths show a not-found page', async () => {
    stubApi({ ...loggedOut, ...settingsWith({}) });
    renderApp('/nope');
    expect(await screen.findByText('صفحه‌ای که دنبالش هستید وجود ندارد')).toBeInTheDocument();
  });
});

describe('guards', () => {
  it('sends a guest from /panel to /login with a safe next', async () => {
    stubApi({ ...loggedOut, ...settingsWith({}) });
    renderApp('/panel');
    await waitFor(() => expect(screen.getByTestId('loc')).toHaveTextContent('/login?next=%2Fpanel'));
  });

  it('sends every non-staff role to its own panel home', async () => {
    const seg: Record<string, string> = { student: 'student', trainer: 'trainer', club_manager: 'club', organization: 'org', referee: 'referee' };
    for (const role of Object.keys(seg)) {
      stubApi({ ...meAs(userOf(role)), ...settingsWith({}) });
      renderApp('/panel');
      await waitFor(() => expect(screen.getByTestId('loc')).toHaveTextContent(`/panel/${seg[role]}`));
      cleanup();
    }
  });

  it.each(STAFF_ROLES)('admin staff role %s gets the separate-panel message and no admin link', async (role) => {
    stubApi({ ...meAs(userOf(role)), ...settingsWith({}) });
    renderApp('/panel');
    const msg = await screen.findByRole('alert');
    expect(msg).toHaveTextContent('پنل مدیریت جداگانه است');
    expect(screen.getByTestId('loc')).toHaveTextContent('/staff-notice');
    // nothing on the page links to or names the admin app
    const hrefs = Array.from(document.querySelectorAll('a')).map((a) => a.getAttribute('href') ?? '');
    expect(hrefs.some((h) => /admin|:5173|^https?:/i.test(h))).toBe(false);
    expect(document.body.innerHTML).not.toMatch(/localhost|5173/);
    // the user menu offers logout only
    screen.getByRole('button', { name: /علی/ }).click();
    expect(screen.queryByRole('menuitem', { name: 'پنل من' })).not.toBeInTheDocument();
  });

  it('shows an error state with retry when session restore fails', async () => {
    stubApi({ 'GET /api/auth/me': () => json(500, { code: 'X', message: 'x' }), ...settingsWith({}) });
    renderApp('/panel');
    expect(await screen.findByRole('alert')).toHaveTextContent('خطایی رخ داد');
  });
});

describe('public shell routes (offline fallback list)', () => {
  it.each(PUBLIC_SHELL_ROUTES)('%s is a real public page for a guest (no redirect, not 404)', async (path) => {
    stubApi({ ...loggedOut, ...settingsWith({}) });
    renderApp(path);
    const main = await screen.findByRole('main');
    expect(screen.getByTestId('loc')).toHaveTextContent(new RegExp(`^${path}$`));
    expect(main).not.toHaveTextContent('صفحه‌ای که دنبالش هستید وجود ندارد');
  });
});
