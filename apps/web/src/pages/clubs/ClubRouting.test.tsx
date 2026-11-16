import { screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { club, verifyResult } from '@/features/clubs/fixtures';
import type { Me } from '@/lib/api';
import { json, mockApi, renderRoutes } from '@/pages/admin/test-utils';
import { routes } from '@/routes/router';

afterEach(() => vi.unstubAllGlobals());

const user = (role: Me['roles'][number]['role']): Me => ({ id: 'u', mobile: '09120000026', roles: [{ role, status: 'approved' }], activeRole: role });
const api = () =>
  mockApi(
    (u) => (u.pathname === '/api/v1/verify/SK-180-0427' ? json(200, verifyResult()) : undefined),
    (u) => (u.pathname === '/api/v1/professional-clubs' ? json(200, [club()]) : undefined),
    (u) => (u.pathname === '/api/v1/professional-clubs/180/membership' ? json(200, { status: 'not_registered' }) : undefined),
    (u) => (u.pathname === '/api/v1/me/certificates' ? json(200, []) : undefined),
    (u) => (u.pathname === '/api/v1/club/coaches' ? json(200, []) : undefined),
    (u) => (u.pathname === '/api/v1/org/clubs' ? json(200, []) : undefined),
    (u) => (u.pathname === '/api/v1/org/summary' ? json(200, { organizationName: 'هیئت', provinceId: 'fars', provinceName: 'فارس', clubCount: 0, coachCount: 0, studentCount: 0 }) : undefined),
    (u) => (u.pathname.startsWith('/api/v1/reference/') ? json(200, []) : undefined),
    (u) => (u.pathname.startsWith('/api/v1/') ? json(200, {}) : undefined),
  );

describe('club routes', () => {
  it('serves public certificate verification without sign-in', async () => {
    api();
    renderRoutes(routes, '/verify-certificate/SK-180-0427', null);
    expect(await screen.findByText('این گواهی معتبر است')).toBeInTheDocument();
  });

  it('sends visitors to login for the join flow', async () => {
    api();
    const { router } = renderRoutes(routes, '/professional-clubs/180/join', null);
    await vi.waitFor(() => expect(router.state.location.pathname).toBe('/login'));
  });

  it('renders the club manager coaches page', async () => {
    api();
    renderRoutes(routes, '/club/coaches', user('club_manager'));
    expect(await screen.findByRole('heading', { level: 1, name: 'مربیان' })).toBeInTheDocument();
  });

  it('renders the legal entity clubs page', async () => {
    api();
    renderRoutes(routes, '/org/clubs', user('legal_entity'));
    expect(await screen.findByRole('heading', { level: 1, name: 'باشگاه‌ها' })).toBeInTheDocument();
  });

  it('gives each role area a «کلوب حرفه‌ای‌ها» page', async () => {
    api();
    renderRoutes(routes, '/student/clubs', user('student'));
    expect(await screen.findByText('گواهی‌های من')).toBeInTheDocument();
  });
});
