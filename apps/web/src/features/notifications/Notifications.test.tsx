import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { fakeAuth, me, mockFetch, renderPage } from '@/test/render';
import { NotificationBell } from './NotificationBell';
import NotificationsPage from './NotificationsPage';

afterEach(() => vi.unstubAllGlobals());

const n = (id: string, over: Record<string, unknown> = {}) => ({
  id,
  type: 'attendance_recorded',
  title: `اعلان ${id}`,
  body: 'متن اعلان',
  read: false,
  createdAt: new Date(Date.now() - 3600_000).toISOString(),
  ...over,
});

const auth = fakeAuth({ user: me({ roles: [{ role: 'student', status: 'approved' }], activeRole: 'student' }) });

describe('NotificationBell', () => {
  it('links to the role notification centre and shows the unread count', async () => {
    mockFetch({ 'GET /notifications/unread-count': () => ({ count: 4 }) });
    renderPage(<NotificationBell role="coach" />, { auth });
    const link = await screen.findByRole('link', { name: 'اعلان‌ها، ۴ خوانده‌نشده' });
    expect(link).toHaveAttribute('href', '/coach/notifications');
  });
});

describe('NotificationsPage', () => {
  it('lists notifications, marks one read and opens its link', async () => {
    const fetch = mockFetch({
      'GET /notifications': () => ({ items: [n('a', { link: '/student/progress' }), n('b', { read: true })], total: 2, unreadCount: 1 }),
      'POST /notifications/a/read': () => n('a', { read: true }),
    });
    renderPage(<NotificationsPage />, { path: '/student/notifications', auth });
    expect(screen.getByRole('heading', { level: 1, name: 'اعلان‌ها' })).toBeInTheDocument();
    await userEvent.click(await screen.findByRole('button', { name: /اعلان a/ }));
    await waitFor(() => expect(screen.getByTestId('where')).toHaveTextContent('/student/progress'));
    expect(fetch.mock.calls.some(([u, i]) => String(u).includes('/notifications/a/read') && i?.method === 'POST')).toBe(true);
  });

  it('shows Latin digits from older notifications in Persian', async () => {
    mockFetch({ 'GET /notifications': () => ({ items: [n('t', { body: 'سارا محمدی — شهریهٔ آبان 1405' })], total: 1, unreadCount: 1 }) });
    renderPage(<NotificationsPage />, { path: '/coach/notifications', auth });
    expect(await screen.findByText('سارا محمدی — شهریهٔ آبان ۱۴۰۵')).toBeInTheDocument();
  });

  it('maps role-neutral API links onto the current role area', async () => {
    const parent = fakeAuth({ user: me({ roles: [{ role: 'parent', status: 'approved' }], activeRole: 'parent' }) });
    mockFetch({
      'GET /notifications': () => ({
        items: [n('w', { type: 'withdrawal_decided', link: '/wallet', read: true })],
        total: 1,
        unreadCount: 0,
      }),
    });
    renderPage(<NotificationsPage />, { path: '/parent/notifications', auth: parent });
    await userEvent.click(await screen.findByRole('button', { name: /اعلان w/ }));
    await waitFor(() => expect(screen.getByTestId('where')).toHaveTextContent('/parent/wallet'));
  });

  it('filters unread and marks all read', async () => {
    let readAll = false;
    const fetch = mockFetch({
      'GET /notifications': (_b, url) =>
        url.searchParams.get('unread') === 'true' || !readAll
          ? { items: readAll ? [] : [n('a')], total: readAll ? 0 : 1, unreadCount: readAll ? 0 : 1 }
          : { items: [n('a', { read: true })], total: 1, unreadCount: 0 },
      'POST /notifications/read-all': () => {
        readAll = true;
        return { updated: 1 };
      },
    });
    renderPage(<NotificationsPage />, { path: '/student/notifications', auth });
    await userEvent.click(await screen.findByRole('tab', { name: /خوانده‌نشده/ }));
    await waitFor(() => expect(fetch.mock.calls.some(([u]) => String(u).includes('unread=true'))).toBe(true));
    await userEvent.click(screen.getByRole('button', { name: 'همه را خواندم' }));
    expect(await screen.findByText('اعلان خوانده‌نشده‌ای ندارید')).toBeInTheDocument();
  });
});
