import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { badges, childDashboard, children, program, skills } from '@/features/family/fixtures';
import { fakeAuth, me, mockFetch, renderPage } from '@/test/render';
import ParentHomePage from './ParentHomePage';
import ParentProfilePage from './ParentProfilePage';

afterEach(() => vi.unstubAllGlobals());

const fee = (over: object = {}) => ({
  classId: 'k1',
  classTitle: 'تکواندو نونهالان آ',
  coachId: 'c1',
  coachName: 'علی رضایی',
  studentId: 's1',
  period: '1405-09',
  periodName: 'آذر 1405',
  current: true,
  amount: 1_800_000,
  status: 'unpaid',
  ...over,
});

const home = (tuition: unknown[]) => ({
  'GET /parent/children': () => children,
  'GET /parent/children/s1/dashboard': () => childDashboard('s1'),
  'GET /parent/children/s1/progress': () => skills,
  'GET /parent/children/s1/badges': () => badges,
  'GET /parent/children/s1/program': () => [program],
  'GET /tuition': (_: unknown, url: URL) => (url.searchParams.get('studentId') === 's1' ? tuition : []),
});

describe('ParentHomePage (p15)', () => {
  it("shows the child's real training program", async () => {
    mockFetch(home([]));
    renderPage(<ParentHomePage />, { path: '/parent' });
    expect(await screen.findByRole('region', { name: 'نونهالان · پایه' })).toHaveTextContent('هفتهٔ ۵ از ۱۲');
    expect(screen.queryByText('به‌زودی')).not.toBeInTheDocument();
  });

  it('shows the tuition card with the unpaid fee and a pay link (board 05)', async () => {
    mockFetch(home([fee({ period: '1405-08', periodName: 'آبان 1405', current: false, status: 'paid' }), fee()]));
    renderPage(<ParentHomePage />, { path: '/parent' });
    const card = await screen.findByRole('region', { name: 'شهریه' });
    expect(card).toHaveTextContent('شهریهٔ آذر');
    expect(card).toHaveTextContent('۱٬۸۰۰٬۰۰۰ تومان');
    expect(card).toHaveTextContent('سررسید: ۱۰ آذر');
    expect(within(card).getByRole('link', { name: 'پرداخت' })).toHaveAttribute('href', '/parent/payments?child=s1');
  });

  it('shows the due day the API reports (admin setting, p5 integration)', async () => {
    mockFetch(home([fee({ dueDay: 5 })]));
    renderPage(<ParentHomePage />, { path: '/parent' });
    const card = await screen.findByRole('region', { name: 'شهریه' });
    expect(card).toHaveTextContent('سررسید: ۵ آذر');
  });

  it('marks an unpaid previous month as overdue and sums its classes', async () => {
    mockFetch(
      home([
        fee({ period: '1405-08', periodName: 'آبان 1405', current: false }),
        fee({ classId: 'k2', period: '1405-08', periodName: 'آبان 1405', current: false, amount: 200_000 }),
        fee(),
      ]),
    );
    renderPage(<ParentHomePage />, { path: '/parent' });
    const card = await screen.findByRole('region', { name: 'شهریه' });
    expect(card).toHaveTextContent('شهریهٔ آبان');
    expect(card).toHaveTextContent('۲٬۰۰۰٬۰۰۰ تومان');
    expect(card).toHaveTextContent('معوق');
  });

  it('says when everything is paid', async () => {
    mockFetch(home([fee({ status: 'paid' })]));
    renderPage(<ParentHomePage />, { path: '/parent' });
    const card = await screen.findByRole('region', { name: 'شهریه' });
    expect(card).toHaveTextContent('شهریهٔ آذر پرداخت شده است');
    expect(within(card).getByRole('link', { name: 'جزئیات' })).toHaveAttribute('href', '/parent/payments?child=s1');
  });
});

describe('ParentProfilePage', () => {
  const auth = () =>
    fakeAuth({ user: me({ id: 'p1', firstName: 'رضا', lastName: 'محمدی', mobile: '09121234567', roles: [{ role: 'parent', status: 'approved' }], activeRole: 'parent' }) });

  it('shows the account, linked children, and links another child', async () => {
    mockFetch({ 'GET /parent/children': () => children });
    renderPage(<ParentProfilePage />, { path: '/parent/profile', auth: auth() });
    expect(screen.getByRole('heading', { name: 'رضا محمدی' })).toBeInTheDocument();
    expect(screen.getByText('۰۹۱۲۱۲۳۴۵۶۷')).toBeInTheDocument();
    const list = await screen.findByRole('list', { name: 'فرزندان متصل' });
    expect(within(list).getAllByRole('listitem')).toHaveLength(children.length);
    expect(within(list).getAllByRole('listitem')[0]).toHaveTextContent(children[0].name);
    expect(screen.getByRole('link', { name: /افزودن فرزند/ })).toHaveAttribute('href', '/parent/link');
  });

  it('unlinks a child after confirming', async () => {
    let list = [...children];
    const calls: string[] = [];
    mockFetch({
      'GET /parent/children': () => list,
      [`DELETE /parent/children/${children[0].id}`]: () => {
        calls.push(children[0].id);
        list = list.slice(1);
        return undefined;
      },
    });
    renderPage(<ParentProfilePage />, { path: '/parent/profile', auth: auth() });
    await screen.findByRole('list', { name: 'فرزندان متصل' });
    await userEvent.click(screen.getAllByRole('button', { name: /قطع اتصال/ })[0]);
    const dialog = await screen.findByRole('dialog');
    expect(dialog).toHaveTextContent(children[0].name);
    await userEvent.click(within(dialog).getByRole('button', { name: 'قطع اتصال' }));
    await waitFor(() => expect(calls).toEqual([children[0].id]));
    await waitFor(() => expect(screen.queryByText(children[0].name)).not.toBeInTheDocument());
  });

  it('signs out', async () => {
    mockFetch({ 'GET /parent/children': () => [] });
    const a = auth();
    renderPage(<ParentProfilePage />, { path: '/parent/profile', auth: a });
    await userEvent.click(screen.getByRole('button', { name: /خروج از حساب/ }));
    expect(a.logout).toHaveBeenCalled();
    expect(await screen.findByTestId('where')).toHaveTextContent('/');
  });
});
