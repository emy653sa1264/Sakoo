import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { apiError, mockFetch, renderPage } from '@/test/render';
import { OrgPerformancePage, OrgProfilePage } from '../org/OrgReportPages';
import { ClubAnnouncementsPage, ClubAttendancePage, ClubClassesPage, ClubFinancePage } from './ClubReportPages';

afterEach(() => vi.unstubAllGlobals());

describe('club reports', () => {
  it('lists classes with coach, time and seats', async () => {
    mockFetch({
      'GET /club/classes': () => [
        { id: 'k1', title: 'تکواندو نوجوانان', disciplineName: 'تکواندو', level: 'beginner', location: 'سالن ۱', schedule: [{ weekday: 0, start: '17:00', end: '18:00' }], capacity: 20, students: 12, coachName: 'رضا کریمی' },
      ],
    });
    renderPage(<ClubClassesPage />, { path: '/club/classes' });
    const row = (await screen.findByRole('rowheader', { name: 'تکواندو نوجوانان' })).closest('tr')!;
    expect(within(row).getByText('شنبه ۱۷:۰۰')).toBeInTheDocument();
    expect(within(row).getByText('۱۲ از ۲۰')).toBeInTheDocument();
  });

  it('asks for another month of attendance', async () => {
    const fetch = mockFetch({ 'GET /club/attendance': () => ({ label: 'آبان', total: { sessions: 0, present: 0, late: 0, absent: 0, rate: null }, rows: [] }) });
    renderPage(<ClubAttendancePage />, { path: '/club/attendance' });
    expect(await screen.findByText('در این ماه حضور و غیابی ثبت نشده است')).toBeInTheDocument();
    await userEvent.selectOptions(screen.getByLabelText('ماه'), '2');
    await waitFor(() => expect(fetch.mock.calls.some(([u]) => String(u).includes('back=2'))).toBe(true));
  });

  it('shows the wallet totals of the club', async () => {
    mockFetch({ 'GET /club/finance': () => ({ balance: 900_000, income: 500_000, expense: 200_000, months: [{ label: 'آبان', income: 500_000, expense: 200_000 }], kinds: [] }) });
    renderPage(<ClubFinancePage />, { path: '/club/finance' });
    expect(await screen.findByText('۹۰۰٬۰۰۰')).toBeInTheDocument();
    expect(within(screen.getByRole('table', { name: 'ماه به ماه' })).getByText(/۳۰۰٬۰۰۰/)).toBeInTheDocument();
  });

  it('a manager without a club profile is told so', async () => {
    mockFetch({ 'GET /club/classes': () => apiError(404, 'CLUB_PROFILE_MISSING', 'باشگاه ندارید.') });
    renderPage(<ClubClassesPage />, { path: '/club/classes' });
    expect(await screen.findByRole('heading', { level: 1, name: 'کلاس‌ها' })).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole('table')).not.toBeInTheDocument());
  });

  it('checks and sends an announcement', async () => {
    const sent: unknown[] = [];
    mockFetch({
      'GET /club/announcements': () => [],
      'POST /club/announcements': (b) => (sent.push(b), { id: 'n1', title: 'تعطیلی', body: 'فردا تعطیل است', audience: 'students', recipients: 12, createdAt: '2026-11-16T06:00:00.000Z' }),
    });
    renderPage(<ClubAnnouncementsPage />, { path: '/club/announcements' });
    await userEvent.click(await screen.findByRole('button', { name: 'ارسال اطلاعیه' }));
    expect(sent).toEqual([]);
    await userEvent.type(screen.getByLabelText('عنوان'), 'تعطیلی باشگاه');
    await userEvent.type(screen.getByLabelText('متن'), 'فردا باشگاه تعطیل است.');
    await userEvent.selectOptions(screen.getByLabelText('گیرندگان'), 'students');
    await userEvent.click(screen.getByRole('button', { name: 'ارسال اطلاعیه' }));
    await waitFor(() => expect(sent).toEqual([{ title: 'تعطیلی باشگاه', body: 'فردا باشگاه تعطیل است.', audience: 'students' }]));
    await waitFor(() => expect(screen.getByLabelText('عنوان')).toHaveValue(''));
  });
});

describe('organization reports', () => {
  it('shows the approved profile and the province totals', async () => {
    mockFetch({
      'GET /org/profile': () => ({ organizationName: 'هیئت فارس', representative: 'مینا راد', position: 'دبیر', provinceName: 'فارس', cityName: 'شیراز' }),
      'GET /org/report': () => ({
        label: 'آبان',
        clubs: [{ id: 'sc1', name: 'باشگاه آرین', cityName: 'شیراز', coaches: 2, students: 12, classes: 3, programs: 1, attendanceRate: 85, averageProgress: null }],
        disciplines: [],
      }),
    });
    const view = renderPage(<OrgProfilePage />, { path: '/org/profile' });
    expect(await screen.findByText('مینا راد')).toBeInTheDocument();
    view.unmount();
    renderPage(<OrgPerformancePage />, { path: '/org/performance' });
    expect(await screen.findByRole('link', { name: 'باشگاه آرین' })).toHaveAttribute('href', '/org/clubs/sc1');
    expect(screen.getByRole('columnheader', { name: 'حضور آبان' })).toBeInTheDocument();
    expect(screen.queryByText('رشته‌ها')).not.toBeInTheDocument();
  });
});
