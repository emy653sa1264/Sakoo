import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { json, meAs, renderApp, settingsWith, stubApi, userOf } from '@/test-utils';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const summary = { firstName: 'علی', lastName: 'رضایی', status: 'approved', memberSince: '2026-01-01T00:00:00.000Z' };
const sections = (n: number) => Array.from({ length: n }, (_, i) => ({ key: `k${i}`, label: `بخش ${i}` }));
const home = (role: string, n: number) => json(200, { role, profileSummary: summary, sections: sections(n) });
const as = (role: string, status: string, extra: object = {}) => meAs({ ...userOf(role), status, ...extra });

describe('status screens', () => {
  it('pending_review shows the review message and SLA', async () => {
    stubApi({ ...as('trainer', 'pending_review'), ...settingsWith({}) });
    renderApp('/status');
    expect(await screen.findByText('مدارک شما در حال بررسی است')).toBeTruthy();
    expect(screen.getByText(/۳ روز کاری/)).toBeTruthy();
  });

  it('rejected shows the reason and resubmits once', async () => {
    const api = stubApi({
      ...as('trainer', 'rejected', { statusReason: 'عکس نامشخص است' }),
      ...settingsWith({}),
      'POST /api/registration/resubmit': () => json(200, { status: 'pending_review' }),
    });
    renderApp('/status');
    expect(await screen.findByText(/عکس نامشخص است/)).toBeTruthy();
    const btn = screen.getByRole('button', { name: 'ارسال مجدد برای بررسی' });
    fireEvent.click(btn);
    fireEvent.click(btn);
    await waitFor(() => expect(api.count('POST /api/registration/resubmit')).toBe(1));
  });

  it('rejected resubmit failure shows the server message', async () => {
    stubApi({
      ...as('trainer', 'rejected'),
      ...settingsWith({}),
      'POST /api/registration/resubmit': () => json(409, { code: 'DOCUMENTS_MISSING', message: 'x' }),
    });
    renderApp('/status');
    fireEvent.click(await screen.findByRole('button', { name: 'ارسال مجدد برای بررسی' }));
    expect(await screen.findByText(/مدارک الزامی بارگذاری نشده/)).toBeTruthy();
  });

  it.each(['suspended', 'blocked'])('%s shows support contact from settings and logout', async (st) => {
    stubApi({ ...as('student', st, { statusReason: 'تخلف' }), ...settingsWith({ phone: '02112345678' }) });
    renderApp('/status');
    expect(await screen.findByText(/تخلف/)).toBeTruthy();
    expect((await screen.findAllByText(/02112345678/)).length).toBeGreaterThan(0);
    expect(await screen.findByText(/پشتیبانی: 02112345678/)).toBeTruthy();
    expect(screen.getByRole('button', { name: 'خروج' })).toBeTruthy();
  });

  it('unverified offers to resume registration', async () => {
    stubApi({ ...as('student', 'unverified'), ...settingsWith({}) });
    renderApp('/status');
    expect(await screen.findByRole('link', { name: 'ادامهٔ ثبت‌نام' })).toBeTruthy();
  });
});

describe('role homes', () => {
  it.each([
    ['student', 'student', 11],
    ['trainer', 'trainer', 17],
    ['club_manager', 'club', 9],
    ['organization', 'org', 9],
    ['referee', 'referee', 7],
  ])('%s renders one tile per section', async (role, seg, n) => {
    stubApi({ ...as(role, 'approved'), ...settingsWith({}), [`GET /api/panel/${seg}/home`]: () => home(role, n) });
    renderApp('/panel');
    await screen.findByText('بخش 0');
    expect(screen.getAllByRole('link', { name: /^بخش \d+$/ })).toHaveLength(n);
    expect(screen.getByTestId('loc').textContent).toBe(`/panel/${seg}`);
  });

  it('wrong-role URL shows Forbidden without calling the home API', async () => {
    const api = stubApi({ ...as('student', 'approved'), ...settingsWith({}) });
    renderApp('/panel/referee');
    expect(await screen.findByText('دسترسی ندارید')).toBeTruthy();
    expect(api.calls.some((c) => c.path.startsWith('/api/panel'))).toBe(false);
  });

  it('403 from the API shows Forbidden', async () => {
    stubApi({ ...as('student', 'approved'), ...settingsWith({}), 'GET /api/panel/student/home': () => json(403, { code: 'FORBIDDEN_ROLE', message: 'x' }) });
    renderApp('/panel/student');
    expect(await screen.findByText('دسترسی ندارید')).toBeTruthy();
  });

  it('network failure shows ErrorState', async () => {
    stubApi({ ...as('student', 'approved'), ...settingsWith({}), 'GET /api/panel/student/home': () => { throw new TypeError('fail'); } });
    renderApp('/panel/student');
    expect(await screen.findByText('خطایی رخ داد')).toBeTruthy();
  });

  it('a tile leads to ComingSoon naming the feature', async () => {
    stubApi({ ...as('student', 'approved'), ...settingsWith({}), 'GET /api/panel/student/home': () => home('student', 2) });
    renderApp('/panel/student');
    fireEvent.click(await screen.findByRole('link', { name: 'بخش 1' }));
    expect(await screen.findByRole('heading', { name: 'بخش 1' })).toBeTruthy();
    expect(screen.getByText(/هنوز آماده نیست/)).toBeTruthy();
  });

  it('unapproved user on /panel goes to /status', async () => {
    stubApi({ ...as('student', 'pending_review'), ...settingsWith({}) });
    renderApp('/panel');
    await screen.findByText('مدارک شما در حال بررسی است');
    expect(screen.getByTestId('loc').textContent).toBe('/status');
  });
});

describe('profile', () => {
  it('shows the profile summary', async () => {
    stubApi({ ...as('student', 'pending_review'), ...settingsWith({}), 'GET /api/profile': () => json(200, { role: 'student', profileSummary: summary, limited: true }) });
    renderApp('/profile');
    expect(await screen.findByRole('heading', { name: 'علی رضایی' })).toBeTruthy();
    expect(screen.getByText(/دسترسی شما محدود/)).toBeTruthy();
  });
});
