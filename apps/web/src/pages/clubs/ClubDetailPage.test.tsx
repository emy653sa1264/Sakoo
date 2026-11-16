import { screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { club, membership } from '@/features/clubs/fixtures';
import { fakeAuth, me, mockFetch, renderPage } from '@/test/render';
import { ClubDetailPage } from './ClubDetailPage';
import { ClubsListPage } from './ClubsListPage';

afterEach(() => vi.unstubAllGlobals());

const signedIn = fakeAuth({ user: me({ firstName: 'سارا', lastName: 'محمدی' }) });

describe('ClubDetailPage (board 07)', () => {
  it('shows the club, requirements and a sign-in CTA for visitors', async () => {
    mockFetch({ 'GET /professional-clubs/180': () => club() });
    renderPage(<ClubDetailPage />, { path: '/professional-clubs/180', pattern: '/professional-clubs/:slug' });
    expect(await screen.findByRole('heading', { level: 1, name: 'کلوب ۱۸۰ درجه‌ای‌ها' })).toBeInTheDocument();
    const path = screen.getByRole('list', { name: 'مسیر عضویت و گواهی' });
    expect(within(path).getAllByRole('listitem')).toHaveLength(6);
    expect(screen.getByRole('heading', { name: 'شرایط پذیرش' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'استاندارد ضبط ویدیو' })).toBeInTheDocument();
    expect(screen.getByText('حفظ حالت حداقل ۵ ثانیه بدون کمک دست')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /عضویت در کلوب/ })).toHaveAttribute(
      'href',
      `/login?next=${encodeURIComponent('/professional-clubs/180/join')}`,
    );
  });

  it('shows the member status card and review state', async () => {
    mockFetch({
      'GET /professional-clubs/180': () => club(),
      'GET /professional-clubs/180/membership': () => membership({ status: 'under_review' }),
    });
    renderPage(<ClubDetailPage />, { path: '/professional-clubs/180', pattern: '/professional-clubs/:slug', auth: signedIn });
    expect(await screen.findByText('ویدیو در حال داوری')).toBeInTheDocument();
    expect(screen.getByText('عضو کلوب هستید')).toBeInTheDocument();
    expect(screen.getByRole('listitem', { current: 'step' })).toHaveTextContent('داوری');
    expect(screen.queryByRole('link', { name: /عضویت در کلوب/ })).not.toBeInTheDocument();
  });

  it('links to the certificate once issued', async () => {
    mockFetch({
      'GET /professional-clubs/180': () => club(),
      'GET /professional-clubs/180/membership': () => membership({ status: 'certificate_issued', certificateCode: 'SK-180-0427' }),
    });
    renderPage(<ClubDetailPage />, { path: '/professional-clubs/180', pattern: '/professional-clubs/:slug', auth: signedIn });
    expect(await screen.findByRole('link', { name: /مشاهدهٔ گواهی/ })).toHaveAttribute('href', '/certificates/SK-180-0427');
  });

  it('sends a correction back to the video upload', async () => {
    mockFetch({
      'GET /professional-clubs/180': () => club(),
      'GET /professional-clubs/180/membership': () =>
        membership({ status: 'correction_required', review: { decision: 'correction', feedback: 'زاویهٔ دوربین از روبه‌رو نیست.', at: '2026-11-15T08:00:00.000Z' } }),
    });
    renderPage(<ClubDetailPage />, { path: '/professional-clubs/180', pattern: '/professional-clubs/:slug', auth: signedIn });
    expect(await screen.findByText('زاویهٔ دوربین از روبه‌رو نیست.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /ارسال دوبارهٔ ویدیو/ })).toHaveAttribute('href', '/professional-clubs/180/join');
  });
});

describe('ClubsListPage', () => {
  it('lists published clubs with fee and link', async () => {
    mockFetch({ 'GET /professional-clubs': () => [club()] });
    renderPage(<ClubsListPage />, { path: '/professional-clubs' });
    const link = await screen.findByRole('link', { name: /کلوب ۱۸۰ درجه‌ای‌ها/ });
    expect(link).toHaveAttribute('href', '/professional-clubs/180');
    expect(screen.getByText('۴۹۰٬۰۰۰ تومان')).toBeInTheDocument();
  });
});
