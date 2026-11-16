import { screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { certificate, club, membership } from '@/features/clubs/fixtures';
import { fakeAuth, me, mockFetch, renderPage } from '@/test/render';
import { MyClubsPage } from './MyClubsPage';

afterEach(() => vi.unstubAllGlobals());

describe('MyClubsPage (/<role>/clubs)', () => {
  it('lists clubs with my membership status and my certificates', async () => {
    mockFetch({
      'GET /professional-clubs': () => [club(), club({ id: 'c2', slug: 'iron', title: 'کلوب پل آهنی', fee: 0 })],
      'GET /professional-clubs/180/membership': () => membership({ status: 'under_review' }),
      'GET /professional-clubs/iron/membership': () => ({ status: 'not_registered' }),
      'GET /me/certificates': () => [certificate()],
    });
    renderPage(<MyClubsPage />, { path: '/student/clubs', auth: fakeAuth({ user: me() }) });
    expect(screen.getByRole('heading', { level: 1, name: 'کلوب حرفه‌ای‌ها' })).toBeInTheDocument();
    expect(await screen.findByText('در حال بررسی')).toBeInTheDocument();
    expect(await screen.findByText('ثبت‌نام نشده')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /کلوب پل آهنی/ })).toHaveAttribute('href', '/professional-clubs/iron');
    expect(await screen.findByRole('link', { name: /SK-180-0427/ })).toHaveAttribute('href', '/certificates/SK-180-0427');
  });

  it('invites to join when there are no certificates yet', async () => {
    mockFetch({
      'GET /professional-clubs': () => [club()],
      'GET /professional-clubs/180/membership': () => ({ status: 'not_registered' }),
      'GET /me/certificates': () => [],
    });
    renderPage(<MyClubsPage />, { path: '/coach/clubs', auth: fakeAuth({ user: me() }) });
    expect(await screen.findByText('هنوز گواهی‌ای ندارید')).toBeInTheDocument();
  });
});
