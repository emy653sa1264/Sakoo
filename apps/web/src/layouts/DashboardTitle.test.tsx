import { screen } from '@testing-library/react';
import { fakeAuth, me, mockFetch, renderPage } from '@/test/render';
import { DashboardLayout } from './DashboardLayout';
import { pageTitle } from '@/lib/nav';

afterEach(() => vi.unstubAllGlobals());

describe('mobile top bar title', () => {
  it.each([
    ['parent', '/parent/link', 'افزودن فرزند'],
    ['student', '/student/link-parent', 'اتصال والدین'],
    ['parent', '/parent/attendance', 'حضور و غیاب'],
    ['parent', '/parent', 'خانه'],
    ['parent', '/parent/messages', 'پیام‌ها'],
    ['coach', '/coach/messages', 'پیام‌ها'],
    ['coach', '/coach/classes/abc', 'کلاس‌ها'],
  ] as const)('%s %s → %s', (role, path, title) => {
    expect(pageTitle(role, path)).toBe(title);
  });

  it('an unknown page under the role home does not read «خانه»', () => {
    expect(pageTitle('parent', '/parent/unknown')).toBeUndefined();
  });

  it('renders the page title in the top bar', async () => {
    mockFetch({ 'GET /notifications/unread-count': () => ({ count: 0 }) });
    renderPage(<DashboardLayout role="parent"><div /></DashboardLayout>, {
      path: '/parent/link',
      auth: fakeAuth({ user: me({ roles: [{ role: 'parent', status: 'approved' }], activeRole: 'parent' }) }),
    });
    expect(screen.getByRole('banner')).toHaveTextContent('افزودن فرزند');
  });
});
