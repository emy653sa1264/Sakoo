import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { OrgClub, OrgClubDetail, OrgSummary } from '@/features/sport-clubs/api';
import { fakeAuth, me, mockFetch, renderPage } from '@/test/render';
import OrgClubDetailPage from './OrgClubDetailPage';
import OrgClubsPage from './OrgClubsPage';
import OrgHomePage from './OrgHomePage';

afterEach(() => vi.unstubAllGlobals());

const auth = fakeAuth({ user: me({ roles: [{ role: 'legal_entity', status: 'approved' }] }) });
const summary: OrgSummary = { organizationName: 'هیئت تکواندو استان فارس', provinceId: 'fars', provinceName: 'فارس', clubCount: 3, coachCount: 5, studentCount: 42 };
const orgClub = (over: Partial<OrgClub> = {}): OrgClub => ({
  id: 'sc1',
  name: 'باشگاه آرین',
  provinceId: 'fars',
  provinceName: 'فارس',
  cityId: 'fars-shiraz',
  cityName: 'شیراز',
  disciplines: [{ id: 'taekwondo', name: 'تکواندو' }],
  coachCount: 2,
  studentCount: 12,
  managerName: 'حمید آرین',
  ...over,
});

describe('OrgHomePage', () => {
  it('shows the province oversight summary', async () => {
    mockFetch({ 'GET /org/summary': () => summary });
    renderPage(<OrgHomePage />, { path: '/org', auth });
    expect(await screen.findByRole('heading', { level: 1, name: 'هیئت تکواندو استان فارس' })).toBeInTheDocument();
    expect(screen.getByText('۴۲')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /باشگاه‌های استان/ })).toHaveAttribute('href', '/org/clubs');
  });
});

describe('OrgClubsPage', () => {
  it('lists clubs in the province and filters by city', async () => {
    const fetch = mockFetch({
      'GET /org/summary': () => summary,
      'GET /org/clubs': () => [orgClub(), orgClub({ id: 'sc2', name: 'باشگاه پارس', cityId: 'fars-marvdasht', cityName: 'مرودشت', managerName: undefined })],
      'GET /reference/provinces/fars/cities': () => [
        { id: 'fars-shiraz', name: 'شیراز' },
        { id: 'fars-marvdasht', name: 'مرودشت' },
      ],
    });
    const user = userEvent.setup();
    renderPage(<OrgClubsPage />, { path: '/org/clubs', auth });
    expect(await screen.findByRole('link', { name: /باشگاه آرین/ })).toHaveAttribute('href', '/org/clubs/sc1');
    expect(screen.getByText(/مدیر: حمید آرین/)).toBeInTheDocument();
    await screen.findByRole('option', { name: 'مرودشت' });
    await user.selectOptions(screen.getByLabelText('شهر'), 'fars-marvdasht');
    expect(fetch.mock.calls.some(([u]) => String(u).includes('cityId=fars-marvdasht'))).toBe(true);
  });
});

describe('OrgClubDetailPage', () => {
  it('shows coaches with counts and no personal student data', async () => {
    const detail: OrgClubDetail = {
      ...orgClub(),
      address: 'شیراز، خیابان زند',
      coaches: [{ name: 'علی رضایی', coachCode: '4218', disciplines: [{ id: 'taekwondo', name: 'تکواندو' }], studentCount: 12 }],
    };
    mockFetch({ 'GET /org/clubs/sc1': () => detail });
    renderPage(<OrgClubDetailPage />, { path: '/org/clubs/sc1', pattern: '/org/clubs/:id', auth });
    expect(await screen.findByRole('heading', { level: 1, name: 'باشگاه آرین' })).toBeInTheDocument();
    expect(screen.getByText('علی رضایی')).toBeInTheDocument();
    expect(screen.getByText(/کد ۴۲۱۸/)).toBeInTheDocument();
    expect(screen.getByText(/اطلاعات شخصی هنرجویان/)).toBeInTheDocument();
  });
});
