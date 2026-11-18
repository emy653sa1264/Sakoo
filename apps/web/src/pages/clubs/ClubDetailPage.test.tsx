import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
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

  it('offers «ثبت اعتراض» on a rejected video only when allowed, files it, then shows it pending', async () => {
    let current = membership({ status: 'rejected', canAppeal: true, review: { decision: 'reject', feedback: 'اسپلیت کامل نیست.', at: '2026-11-15T08:00:00.000Z' } });
    const fetch = mockFetch({
      'GET /professional-clubs/180': () => club(),
      'GET /professional-clubs/180/membership': () => current,
      'POST /professional-clubs/180/membership/appeal': () => {
        current = { ...current, canAppeal: false, appeal: { status: 'pending', reason: 'استاندارد را رعایت کرده‌ام.', filedAt: '2026-11-16T08:00:00.000Z' } };
        return current;
      },
    });
    const user = userEvent.setup();
    renderPage(<ClubDetailPage />, { path: '/professional-clubs/180', pattern: '/professional-clubs/:slug', auth: signedIn });
    await user.click(await screen.findByRole('button', { name: 'ثبت اعتراض' }));
    await user.type(screen.getByLabelText('دلیل اعتراض'), 'کوتاه');
    await user.click(screen.getByRole('button', { name: 'ارسال اعتراض' }));
    expect(await screen.findByText('دلیل را حداقل در ۱۰ کاراکتر بنویسید.')).toBeInTheDocument();
    await user.clear(screen.getByLabelText('دلیل اعتراض'));
    await user.type(screen.getByLabelText('دلیل اعتراض'), 'استاندارد را رعایت کرده‌ام.');
    await user.click(screen.getByRole('button', { name: 'ارسال اعتراض' }));
    expect(await screen.findByText(/در انتظار بررسی مدیر است/)).toBeInTheDocument();
    const call = fetch.mock.calls.find(([u]) => String(u).endsWith('/appeal'));
    expect(JSON.parse(String(call![1]!.body))).toEqual({ reason: 'استاندارد را رعایت کرده‌ام.' });
    expect(screen.queryByRole('button', { name: 'ثبت اعتراض' })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /شروع دوباره/ })).not.toBeInTheDocument();
  });

  it('shows no appeal button when the server does not allow it, and the denied result with the last chance', async () => {
    mockFetch({
      'GET /professional-clubs/180': () => club(),
      'GET /professional-clubs/180/membership': () =>
        membership({
          status: 'video_pending',
          canAppeal: false,
          extraSubmission: 'available',
          appeal: { status: 'denied', reason: 'x'.repeat(12), filedAt: '2026-11-16T08:00:00.000Z', decisionNote: 'ویدیو استاندارد را رعایت نمی‌کند.' },
        }),
    });
    renderPage(<ClubDetailPage />, { path: '/professional-clubs/180', pattern: '/professional-clubs/:slug', auth: signedIn });
    expect(await screen.findByText('اعتراض شما رد شد.')).toBeInTheDocument();
    expect(screen.getByText(/ویدیو استاندارد را رعایت نمی‌کند/)).toBeInTheDocument();
    expect(screen.getByText('فقط یک بار دیگر می‌توانید ویدیوی جدید بارگذاری کنید.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'ثبت اعتراض' })).not.toBeInTheDocument();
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
