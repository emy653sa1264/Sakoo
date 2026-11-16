import { fireEvent, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { certificate, membership, membershipDetail } from '@/features/clubs/fixtures';
import type { MembershipDetail } from '@/features/clubs/types';
import { admin, authValue } from '@/pages/admin/test-utils';
import { mockFetch, renderPage } from '@/test/render';
import { VideoReviewCard } from '../components/WeeklyBars';
import CertificatesAdminPage from './CertificatesAdminPage';
import ClubReviewPage from './ClubReviewPage';
import ClubReviewQueuePage from './ClubReviewQueuePage';

beforeAll(() => {
  URL.createObjectURL ??= () => 'blob:video';
  URL.revokeObjectURL ??= () => {};
});
afterEach(() => vi.unstubAllGlobals());

const auth = authValue(admin);
const list = (items = [membership()], total = items.length) => ({ items, total, page: 1, limit: 20 });
const video = () => new Response('mp4', { status: 200, headers: { 'Content-Type': 'video/mp4' } });

describe('ClubReviewQueuePage', () => {
  it('shows the review queue with per-status counts and links each row', async () => {
    mockFetch({
      'GET /admin/club-memberships': (_b, url) => {
        const s = url.searchParams.get('status');
        if (url.searchParams.get('limit') === '1') return list([], s === 'under_review' ? 9 : s === 'approved' ? 2 : 0);
        return s === 'under_review' ? list([membership(), membership({ id: 'm2', holderName: 'امیرعلی کاظمی' })]) : list([]);
      },
    });
    renderPage(<ClubReviewQueuePage />, { path: '/admin/clubs', auth });
    expect(screen.getByRole('heading', { level: 1, name: 'داوری ویدیوی کلوب‌ها' })).toBeInTheDocument();
    expect(await screen.findByRole('tab', { name: /در صف داوری ۹/ })).toHaveAttribute('aria-selected', 'true');
    expect(await screen.findByRole('link', { name: /سارا محمدی/ })).toHaveAttribute('href', '/admin/clubs/m1');
    expect(screen.getByRole('link', { name: /امیرعلی کاظمی/ })).toHaveAttribute('href', '/admin/clubs/m2');
  });
});

describe('ClubReviewPage', () => {
  function setup(detail: MembershipDetail = membershipDetail()) {
    let current = detail;
    const fetch = mockFetch({
      'GET /admin/club-memberships/m1': () => current,
      'GET /files/v1': video,
      'POST /admin/club-memberships/m1/review': (b) => {
        const d = (b as { decision: string }).decision;
        current = { ...current, status: d === 'approve' ? 'approved' : d === 'reject' ? 'rejected' : 'correction_required' };
        return current;
      },
      'POST /admin/club-memberships/m1/certificate': () => {
        current = { ...current, status: 'certificate_issued', certificateCode: 'SK-180-0428' };
        return certificate({ code: 'SK-180-0428' });
      },
    });
    renderPage(<ClubReviewPage />, { path: '/admin/clubs/m1', pattern: '/admin/clubs/:id', auth });
    return fetch;
  }

  it('plays the video via an authenticated blob and approves with scores, then issues the certificate', async () => {
    const fetch = setup();
    const user = userEvent.setup();
    expect(await screen.findByRole('heading', { level: 1, name: 'سارا محمدی' })).toBeInTheDocument();
    expect((await screen.findByLabelText('ویدیوی ارسالی')).getAttribute('src')).toMatch(/^blob:/);
    const fileCall = fetch.mock.calls.find(([u]) => String(u).endsWith('/files/v1'));
    expect(fileCall).toBeTruthy();

    const approve = screen.getByRole('button', { name: 'تأیید' });
    await user.click(approve);
    expect(await screen.findByText('برای تأیید، هر سه امتیاز را وارد کنید.')).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('زاویه'), { target: { value: '10' } });
    fireEvent.change(screen.getByLabelText('پایداری'), { target: { value: '9' } });
    fireEvent.change(screen.getByLabelText('اجرای بدون کمک'), { target: { value: '10' } });
    await user.click(approve);

    const review = fetch.mock.calls.find(([u]) => String(u).endsWith('/review'));
    expect(JSON.parse(String(review![1]!.body))).toEqual({ decision: 'approve', scores: { angle: 10, stability: 9, unassisted: 10 } });

    await user.click(await screen.findByRole('button', { name: /صدور گواهی/ }));
    expect(await screen.findByRole('link', { name: /SK-180-0428/ })).toHaveAttribute('href', '/certificates/SK-180-0428');
  });

  it('requires a 10+ character message for correction and reject', async () => {
    const fetch = setup();
    const user = userEvent.setup();
    await screen.findByRole('heading', { level: 1, name: 'سارا محمدی' });
    await user.type(screen.getByLabelText('پیام به متقاضی'), 'کوتاه');
    await user.click(screen.getByRole('button', { name: /درخواست اصلاح/ }));
    expect(await screen.findByText('دلیل را حداقل در ۱۰ کاراکتر بنویسید.')).toBeInTheDocument();
    expect(fetch.mock.calls.some(([u]) => String(u).endsWith('/review'))).toBe(false);

    await user.click(screen.getByLabelText('پیام به متقاضی'));
    await user.paste(' زاویهٔ دوربین از روبه‌رو نیست');
    await user.click(screen.getByRole('button', { name: /درخواست اصلاح/ }));
    const review = fetch.mock.calls.find(([u]) => String(u).endsWith('/review'));
    expect(JSON.parse(String(review![1]!.body))).toEqual({ decision: 'correction', feedback: 'کوتاه زاویهٔ دوربین از روبه‌رو نیست' });
    expect(await screen.findByRole('heading', { name: 'نتیجهٔ داوری' })).toBeInTheDocument();
  });

  it('hides the decision form once a decision exists', async () => {
    setup(membershipDetail({ status: 'rejected', review: { decision: 'reject', feedback: 'اسپلیت کامل نیست.', at: '2026-11-15T08:00:00.000Z' } }));
    expect(await screen.findByText('اسپلیت کامل نیست.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'تأیید' })).not.toBeInTheDocument();
  });
});

describe('CertificatesAdminPage', () => {
  it('issues certificates for approved members and revokes by code with a reason', async () => {
    const fetch = mockFetch({
      'GET /admin/club-memberships': () => list([membership({ status: 'approved' })]),
      'POST /admin/club-memberships/m1/certificate': () => certificate({ code: 'SK-180-0428' }),
      'POST /admin/certificates/SK-180-0427/revoke': () => certificate({ status: 'revoked' }),
    });
    const user = userEvent.setup();
    renderPage(<CertificatesAdminPage />, { path: '/admin/certificates', auth });
    const row = (await screen.findByText('سارا محمدی')).closest('li')!;
    await user.click(within(row).getByRole('button', { name: /صدور گواهی/ }));
    expect(fetch.mock.calls.some(([u]) => String(u).endsWith('/m1/certificate'))).toBe(true);

    await user.type(screen.getByLabelText('شمارهٔ گواهی'), 'sk-180-0427');
    await user.click(screen.getByLabelText('دلیل ابطال'));
    await user.paste('ویدیوی ارسالی متعلق به شخص دیگری بود.');
    await user.click(screen.getByRole('button', { name: 'ابطال گواهی' }));
    const revoke = fetch.mock.calls.find(([u]) => String(u).endsWith('/revoke'));
    expect(JSON.parse(String(revoke![1]!.body))).toEqual({ reason: 'ویدیوی ارسالی متعلق به شخص دیگری بود.' });
  });
});

describe('VideoReviewCard (board 06)', () => {
  it('shows the oldest submission in the queue and links to its review', async () => {
    mockFetch({ 'GET /admin/club-memberships': () => list([membership({ holderName: 'مریم کاظمی' })], 9) });
    renderPage(<VideoReviewCard />, { path: '/admin', auth });
    expect(await screen.findByText(/مریم کاظمی · ارسال/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /داوری ویدیوی مریم کاظمی/ })).toHaveAttribute('href', '/admin/clubs/m1');
  });

  it('says the queue is empty', async () => {
    mockFetch({ 'GET /admin/club-memberships': () => list([], 0) });
    renderPage(<VideoReviewCard />, { path: '/admin', auth });
    expect(await screen.findByText('هنوز ویدیویی در صف داوری نیست')).toBeInTheDocument();
  });
});
