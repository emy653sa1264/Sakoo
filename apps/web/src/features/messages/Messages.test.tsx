import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { fakeAuth, me, mockFetch, renderPage } from '@/test/render';
import ParentMessagesPage from '@/pages/parent/ParentMessagesPage';
import CoachMessagesPage from '@/pages/coach/messages/CoachMessagesPage';
import { NotificationBell } from '@/features/notifications/NotificationBell';

afterEach(() => vi.unstubAllGlobals());

const parent = fakeAuth({ user: me({ id: 'p1', roles: [{ role: 'parent', status: 'approved' }], activeRole: 'parent' }) });
const coach = fakeAuth({ user: me({ id: 'c1', roles: [{ role: 'coach', status: 'approved' }], activeRole: 'coach' }) });

const threads = [
  {
    peerId: 'c1',
    peerName: 'علی رضایی',
    children: [{ id: 's1', name: 'سارا محمدی' }],
    unread: 2,
    lastMessage: { id: 'm2', body: 'سارا امروز عالی بود', fromMe: false, createdAt: '2026-11-16T10:00:00.000Z' },
  },
  { peerId: 'c2', peerName: 'مریم کاظمی', children: [{ id: 's2', name: 'آرش محمدی' }], unread: 0, lastMessage: null },
];
const page = {
  peer: { id: 'c1', name: 'علی رضایی', children: [{ id: 's1', name: 'سارا محمدی' }] },
  items: [
    { id: 'm1', body: 'سلام، سارا فردا نمی‌آید.', fromMe: true, createdAt: '2026-11-16T09:00:00.000Z' },
    { id: 'm2', body: 'سارا امروز عالی بود', fromMe: false, createdAt: '2026-11-16T10:00:00.000Z' },
  ],
  hasMore: false,
};

describe('ParentMessagesPage', () => {
  it('lists threads with coach, children, last message and unread count', async () => {
    mockFetch({ 'GET /parent/messages/threads': () => threads });
    renderPage(<ParentMessagesPage />, { path: '/parent/messages', auth: parent });
    const list = await screen.findByRole('list', { name: 'گفت‌وگوها' });
    const items = within(list).getAllByRole('link');
    expect(items).toHaveLength(2);
    expect(items[0]).toHaveTextContent('علی رضایی');
    expect(items[0]).toHaveTextContent('مربی سارا');
    expect(items[0]).toHaveTextContent('سارا امروز عالی بود');
    expect(items[0]).toHaveTextContent('۲');
    expect(items[0]).toHaveAttribute('href', '/parent/messages?coach=c1');
    expect(items[1]).toHaveTextContent('هنوز پیامی نیست');
  });

  it('opens a thread from ?coach= and sends a message', async () => {
    const sent: unknown[] = [];
    const fetch = mockFetch({
      'GET /parent/messages/threads': () => threads,
      'GET /parent/messages/threads/c1': () => page,
      'POST /parent/messages/threads/c1': (b) => {
        sent.push(b);
        return { id: 'm3', body: (b as { body: string }).body, fromMe: true, createdAt: '2026-11-16T11:00:00.000Z' };
      },
    });
    renderPage(<ParentMessagesPage />, { path: '/parent/messages?coach=c1', auth: parent });
    const thread = await screen.findByRole('log', { name: /گفت‌وگو با علی رضایی/ });
    expect(await within(thread).findByText('سلام، سارا فردا نمی‌آید.')).toBeInTheDocument();
    expect(within(thread).getByText('سارا امروز عالی بود')).toBeInTheDocument();

    const box = screen.getByLabelText('متن پیام');
    const send = screen.getByRole('button', { name: 'ارسال' });
    expect(send).toBeDisabled();
    await userEvent.type(box, 'ممنون از شما');
    await userEvent.click(send);
    await waitFor(() => expect(sent).toEqual([{ body: 'ممنون از شما' }]));
    expect(await within(thread).findByText('ممنون از شما')).toBeInTheDocument();
    expect(box).toHaveValue('');
    expect(fetch).toHaveBeenCalled();
  });

  it('refreshes the notification bell once the thread is opened (its message notifications are read)', async () => {
    let unread = 1;
    mockFetch({
      'GET /parent/messages/threads': () => threads,
      'GET /parent/messages/threads/c1': () => {
        unread = 0;
        return page;
      },
      'GET /notifications/unread-count': () => ({ count: unread }),
    });
    renderPage(
      <>
        <NotificationBell role="parent" />
        <ParentMessagesPage />
      </>,
      { path: '/parent/messages?coach=c1', auth: parent },
    );
    await screen.findByRole('log', { name: /گفت‌وگو با علی رضایی/ });
    await waitFor(() => expect(screen.getByRole('link', { name: 'اعلان‌ها' })).toBeInTheDocument());
  });

  it('shows an empty state when no child is linked to a coach', async () => {
    mockFetch({ 'GET /parent/messages/threads': () => [] });
    renderPage(<ParentMessagesPage />, { path: '/parent/messages', auth: parent });
    expect(await screen.findByText('هنوز گفت‌وگویی نیست')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'افزودن فرزند' })).toHaveAttribute('href', '/parent/link');
  });
});

describe('CoachMessagesPage', () => {
  it("lists parents with their children and opens ?parent= threads", async () => {
    mockFetch({
      'GET /coach/messages/threads': () => [{ ...threads[0], peerId: 'p1', peerName: 'رضا محمدی' }],
      'GET /coach/messages/threads/p1': () => ({ ...page, peer: { id: 'p1', name: 'رضا محمدی', children: page.peer.children } }),
    });
    renderPage(<CoachMessagesPage />, { path: '/coach/messages?parent=p1', auth: coach });
    const list = await screen.findByRole('list', { name: 'گفت‌وگوها' });
    expect(within(list).getByRole('link')).toHaveTextContent('والد سارا');
    expect(within(list).getByRole('link')).toHaveAttribute('href', '/coach/messages?parent=p1');
    expect(await screen.findByRole('log', { name: /گفت‌وگو با رضا محمدی/ })).toBeInTheDocument();
  });
});
