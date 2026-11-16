import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { apiError, fakeAuth, me, mockFetch, renderPage } from '@/test/render';
import type { CoachInfo } from '@/features/family/types';
import StudentCoachesPage from './StudentCoachesPage';

afterEach(() => vi.unstubAllGlobals());

const auth = fakeAuth({ user: me({ roles: [{ role: 'student', status: 'approved' }] }) });
const ali: CoachInfo = { id: 'c1', name: 'علی رضایی', coachCode: '4218', disciplines: ['تکواندو'], city: 'شیراز' };
const maryam: CoachInfo = { id: 'c2', name: 'مریم کاظمی', coachCode: '5218', disciplines: ['کاراته'] };
const callOf = (fetch: ReturnType<typeof mockFetch>, method: string, part: string) =>
  fetch.mock.calls.find(([u, i]) => String(u).includes(part) && i?.method === method);

describe('StudentCoachesPage — «مربیان من»', () => {
  it('lists every coach with code and disciplines', async () => {
    mockFetch({ 'GET /student/coaches': () => [ali, maryam], 'GET /student/coach-invites': () => [] });
    renderPage(<StudentCoachesPage />, { path: '/student/coaches', auth });
    const list = await screen.findByRole('list', { name: 'مربیان من' });
    expect(within(list).getAllByRole('listitem')).toHaveLength(2);
    expect(within(list).getByText('علی رضایی')).toBeInTheDocument();
    expect(within(list).getByText(/کاراته · کد ۵۲۱۸/)).toBeInTheDocument();
    expect(screen.queryByRole('list', { name: 'دعوت‌های مربیان' })).not.toBeInTheDocument();
  });

  it('adds a coach by code (Persian digits) and refreshes the list', async () => {
    const u = userEvent.setup();
    let coaches = [ali];
    const fetch = mockFetch({
      'GET /student/coaches': () => coaches,
      'GET /student/coach-invites': () => [],
      'POST /student/coaches': () => {
        coaches = [ali, maryam];
        return maryam;
      },
    });
    renderPage(<StudentCoachesPage />, { path: '/student/coaches', auth });
    await screen.findByText('علی رضایی');
    await u.click(screen.getByRole('button', { name: 'افزودن مربی' }));
    await u.type(screen.getByLabelText('کد مربی'), '۵۲۱۸');
    await u.click(screen.getByRole('button', { name: 'افزودن' }));
    await waitFor(() => expect(JSON.parse(String(callOf(fetch, 'POST', '/student/coaches')![1]!.body))).toEqual({ coachCode: '5218' }));
    expect(await screen.findByText('مریم کاظمی')).toBeInTheDocument();
  });

  it('shows a server error for an unknown code', async () => {
    const u = userEvent.setup();
    mockFetch({
      'GET /student/coaches': () => [ali],
      'GET /student/coach-invites': () => [],
      'POST /student/coaches': () => apiError(404, 'COACH_NOT_FOUND', 'مربی تأییدشده‌ای با این کد یافت نشد.'),
    });
    renderPage(<StudentCoachesPage />, { path: '/student/coaches', auth });
    await u.click(await screen.findByRole('button', { name: 'افزودن مربی' }));
    await u.type(screen.getByLabelText('کد مربی'), '9999');
    await u.click(screen.getByRole('button', { name: 'افزودن' }));
    expect(await screen.findByText('مربی تأییدشده‌ای با این کد یافت نشد.')).toBeInTheDocument();
    expect(screen.getByLabelText('کد مربی')).toHaveAttribute('aria-invalid', 'true');
  });

  it('accepts and declines coach invitations', async () => {
    const u = userEvent.setup();
    let coaches = [ali];
    let invites = [{ ...maryam, invitedAt: '2026-11-10T10:00:00.000Z' }, { id: 'c3', name: 'نرگس توکلی', coachCode: '6000', disciplines: [], invitedAt: '2026-11-11T10:00:00.000Z' }];
    const fetch = mockFetch({
      'GET /student/coaches': () => coaches,
      'GET /student/coach-invites': () => invites,
      'POST /student/coach-invites/c2/accept': () => {
        coaches = [ali, maryam];
        invites = invites.filter((i) => i.id !== 'c2');
        return maryam;
      },
      'POST /student/coach-invites/c3/decline': () => {
        invites = invites.filter((i) => i.id !== 'c3');
        return new Response(null, { status: 204 });
      },
    });
    renderPage(<StudentCoachesPage />, { path: '/student/coaches', auth });
    const pending = await screen.findByRole('list', { name: 'دعوت‌های مربیان' });
    await u.click(within(pending).getByRole('button', { name: 'پذیرفتن دعوت مریم کاظمی' }));
    await waitFor(() => expect(callOf(fetch, 'POST', '/coach-invites/c2/accept')).toBeTruthy());
    expect(await within(await screen.findByRole('list', { name: 'مربیان من' })).findByText('مریم کاظمی')).toBeInTheDocument();
    await u.click(screen.getByRole('button', { name: 'رد دعوت نرگس توکلی' }));
    await waitFor(() => expect(screen.queryByRole('list', { name: 'دعوت‌های مربیان' })).not.toBeInTheDocument());
    expect(callOf(fetch, 'POST', '/coach-invites/c3/decline')).toBeTruthy();
  });
});
