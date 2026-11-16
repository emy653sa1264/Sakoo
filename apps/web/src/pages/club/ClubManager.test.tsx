import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ClubCoach, ClubStudent, SportClubProfile } from '@/features/sport-clubs/api';
import { apiError, fakeAuth, me, mockFetch, renderPage } from '@/test/render';
import ClubCoachesPage from './ClubCoachesPage';
import ClubHomePage from './ClubHomePage';
import ClubProfilePage from './ClubProfilePage';
import ClubStudentsPage from './ClubStudentsPage';

afterEach(() => vi.unstubAllGlobals());

const auth = fakeAuth({ user: me({ firstName: 'حمید', lastName: 'آرین', roles: [{ role: 'club_manager', status: 'approved' }] }) });
const ref = {
  'GET /reference/provinces': () => [
    { id: 'fars', name: 'فارس' },
    { id: 'tehran', name: 'تهران' },
  ],
  'GET /reference/provinces/fars/cities': () => [{ id: 'fars-shiraz', name: 'شیراز' }],
  'GET /reference/disciplines': () => [
    { id: 'taekwondo', name: 'تکواندو' },
    { id: 'wushu', name: 'ووشو' },
  ],
};
const profile = (over: Partial<SportClubProfile> = {}): SportClubProfile => ({
  id: 'sc1',
  name: 'باشگاه آرین',
  provinceId: 'fars',
  provinceName: 'فارس',
  cityId: 'fars-shiraz',
  cityName: 'شیراز',
  address: 'شیراز، خیابان زند',
  phone: '07132345678',
  disciplines: [{ id: 'taekwondo', name: 'تکواندو' }],
  coachCount: 1,
  studentCount: 2,
  ...over,
});
const coach = (over: Partial<ClubCoach> = {}): ClubCoach => ({
  id: 'c1',
  name: 'علی رضایی',
  coachCode: '4218',
  disciplines: [{ id: 'taekwondo', name: 'تکواندو' }],
  status: 'active',
  studentCount: 2,
  ...over,
});
const notFound = () => apiError(404, 'CLUB_PROFILE_NOT_FOUND', 'هنوز مشخصات باشگاه ثبت نشده است.');

describe('ClubProfilePage', () => {
  it('creates the club profile on first save', async () => {
    const fetch = mockFetch({ ...ref, 'GET /club/profile': notFound, 'PUT /club/profile': (b) => profile(b as Partial<SportClubProfile>) });
    const user = userEvent.setup();
    renderPage(<ClubProfilePage />, { path: '/club/profile', auth });
    expect(await screen.findByText(/هنوز مشخصات باشگاه را ثبت نکرده‌اید/)).toBeInTheDocument();
    await user.type(screen.getByLabelText('نام باشگاه'), 'باشگاه آرین');
    await screen.findByRole('option', { name: 'فارس' });
    await user.selectOptions(screen.getByLabelText('استان'), 'fars');
    await screen.findByRole('option', { name: 'شیراز' });
    await user.selectOptions(screen.getByLabelText('شهر'), 'fars-shiraz');
    await user.click(screen.getByRole('checkbox', { name: 'تکواندو' }));
    await user.type(screen.getByLabelText(/تلفن/), '۰۷۱۳۲۳۴۵۶۷۸');
    await user.click(screen.getByRole('button', { name: 'ذخیرهٔ مشخصات' }));
    const put = fetch.mock.calls.find(([, i]) => i?.method === 'PUT');
    expect(JSON.parse(String(put![1]!.body))).toEqual({
      name: 'باشگاه آرین',
      provinceId: 'fars',
      cityId: 'fars-shiraz',
      phone: '07132345678',
      disciplines: ['taekwondo'],
    });
  });

  it('asks for at least one discipline', async () => {
    const fetch = mockFetch({ ...ref, 'GET /club/profile': () => profile({ disciplines: [] }) });
    const user = userEvent.setup();
    renderPage(<ClubProfilePage />, { path: '/club/profile', auth });
    expect(await screen.findByDisplayValue('باشگاه آرین')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'ذخیرهٔ مشخصات' }));
    expect(await screen.findByText('حداقل یک رشته را انتخاب کنید.')).toBeInTheDocument();
    expect(fetch.mock.calls.some(([, i]) => i?.method === 'PUT')).toBe(false);
  });
});

describe('ClubCoachesPage', () => {
  it('invites a coach by code, shows pending and removes after confirmation', async () => {
    let coaches = [coach()];
    const fetch = mockFetch({
      'GET /club/coaches': () => coaches,
      'POST /club/coaches': () => {
        const c = coach({ id: 'c2', name: 'نرگس توکلی', coachCode: '5120', status: 'pending', studentCount: 0 });
        coaches = [...coaches, c];
        return c;
      },
      'DELETE /club/coaches/c1': () => {
        coaches = coaches.filter((c) => c.id !== 'c1');
        return undefined;
      },
    });
    const user = userEvent.setup();
    renderPage(<ClubCoachesPage />, { path: '/club/coaches', auth });
    expect(await screen.findByText('علی رضایی')).toBeInTheDocument();
    await user.type(screen.getByLabelText('کد مربی'), '۵۱۲۰');
    await user.click(screen.getByRole('button', { name: 'ارسال دعوت' }));
    const post = fetch.mock.calls.find(([, i]) => i?.method === 'POST');
    expect(JSON.parse(String(post![1]!.body))).toEqual({ coachCode: '5120' });
    const pending = (await screen.findByText('نرگس توکلی')).closest('li')!;
    expect(within(pending).getByText('در انتظار پذیرش مربی')).toBeInTheDocument();

    const active = screen.getByText('علی رضایی').closest('li')!;
    await user.click(within(active).getByRole('button', { name: 'حذف علی رضایی' }));
    await user.click(await screen.findByRole('button', { name: 'حذف از باشگاه' }));
    expect(fetch.mock.calls.some(([u, i]) => String(u).endsWith('/club/coaches/c1') && i?.method === 'DELETE')).toBe(true);
  });

  it('rejects codes that are not 4 digits', async () => {
    const fetch = mockFetch({ 'GET /club/coaches': () => [] });
    const user = userEvent.setup();
    renderPage(<ClubCoachesPage />, { path: '/club/coaches', auth });
    await user.type(await screen.findByLabelText('کد مربی'), '12');
    await user.click(screen.getByRole('button', { name: 'ارسال دعوت' }));
    expect(await screen.findByText('کد مربی ۴ رقم است.')).toBeInTheDocument();
    expect(fetch.mock.calls.some(([, i]) => i?.method === 'POST')).toBe(false);
  });

  it('points to the profile when the club has no profile yet', async () => {
    mockFetch({ 'GET /club/coaches': notFound });
    renderPage(<ClubCoachesPage />, { path: '/club/coaches', auth });
    expect(await screen.findByRole('link', { name: 'ثبت مشخصات باشگاه' })).toHaveAttribute('href', '/club/profile');
  });
});

describe('ClubStudentsPage', () => {
  it('lists students and filters by coach', async () => {
    const students: ClubStudent[] = [
      { id: 's1', name: 'سارا محمدی', coachId: 'c1', coachName: 'علی رضایی', since: '2026-10-01T08:00:00.000Z' },
      { id: 's2', name: 'امیرعلی کاظمی', coachId: 'c1', coachName: 'علی رضایی' },
    ];
    const fetch = mockFetch({ 'GET /club/coaches': () => [coach()], 'GET /club/students': () => students });
    const user = userEvent.setup();
    renderPage(<ClubStudentsPage />, { path: '/club/students', auth });
    expect(await screen.findByText('سارا محمدی')).toBeInTheDocument();
    expect(screen.getByText('۲ هنرجو')).toBeInTheDocument();
    await screen.findByRole('option', { name: 'علی رضایی' });
    await user.selectOptions(screen.getByLabelText('مربی'), 'c1');
    expect(fetch.mock.calls.some(([u]) => String(u).includes('coachId=c1'))).toBe(true);
  });
});

describe('ClubHomePage', () => {
  it('summarises the club', async () => {
    mockFetch({ 'GET /club/profile': () => profile(), 'GET /club/coaches': () => [coach(), coach({ id: 'c2', status: 'pending', name: 'نرگس توکلی' })] });
    renderPage(<ClubHomePage />, { path: '/club', auth });
    expect(await screen.findByRole('heading', { level: 1, name: 'باشگاه آرین' })).toBeInTheDocument();
    expect(screen.getByText('شیراز، فارس')).toBeInTheDocument();
    expect(await screen.findByText('۱ دعوت در انتظار پذیرش')).toBeInTheDocument();
  });

  it('invites the manager to set up the club', async () => {
    mockFetch({ 'GET /club/profile': notFound, 'GET /club/coaches': notFound });
    renderPage(<ClubHomePage />, { path: '/club', auth });
    expect(await screen.findByRole('link', { name: 'ثبت مشخصات باشگاه' })).toHaveAttribute('href', '/club/profile');
  });
});
