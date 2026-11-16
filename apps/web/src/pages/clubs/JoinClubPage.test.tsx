import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { club, membership } from '@/features/clubs/fixtures';
import type { Membership } from '@/features/clubs/types';
import { fakeAuth, me, mockFetch, renderPage } from '@/test/render';
import { JoinClubPage } from './JoinClubPage';

const goToGateway = vi.fn();
vi.mock('@/features/commerce/redirect', () => ({ goToGateway: (u: string) => goToGateway(u) }));

afterEach(() => {
  vi.unstubAllGlobals();
  goToGateway.mockReset();
});

const PATH = { path: '/professional-clubs/180/join', pattern: '/professional-clubs/:slug/join' };
const disciplines = () => [
  { id: 'taekwondo', name: 'تکواندو' },
  { id: 'wushu', name: 'ووشو' },
];

/** Stubs XMLHttpRequest uploads to /files (progress 50 → done). */
function stubXhrUpload(id = 'v9') {
  const urls: string[] = [];
  class FakeXhr {
    upload: { onprogress?: (e: { lengthComputable: boolean; loaded: number; total: number }) => void } = {};
    status = 201;
    responseText = JSON.stringify({ id, mime: 'video/mp4', size: 20, originalName: 'split.mp4' });
    withCredentials = false;
    onload?: () => void;
    onerror?: () => void;
    open(_m: string, url: string) {
      urls.push(url);
    }
    setRequestHeader() {}
    send() {
      this.upload.onprogress?.({ lengthComputable: true, loaded: 10, total: 20 });
      this.onload?.();
    }
  }
  vi.stubGlobal('XMLHttpRequest', FakeXhr);
  return urls;
}

describe('JoinClubPage', () => {
  it('collects a name when missing, then sends the fee to the shared payment gateway', async () => {
    let current: Membership | { status: 'not_registered' } = { status: 'not_registered' };
    const fetch = mockFetch({
      'GET /professional-clubs/180': () => club(),
      'GET /reference/disciplines': disciplines,
      'GET /professional-clubs/180/membership': () => current,
      'POST /professional-clubs/180/membership': () => (current = membership({ status: 'registered', payment: undefined, video: undefined })),
      'POST /professional-clubs/180/membership/payment': () => ({
        ...(current = membership({ status: 'payment_pending', payment: { amount: 490000, trackId: 'mock-7', status: 'pending' }, video: undefined })),
        amount: 490000,
        trackId: 'mock-7',
        paymentId: 'pay-7',
        redirectUrl: '/api/v1/payments/mock-gateway/mock-7',
        payUrl: '/api/v1/payments/mock-gateway/mock-7',
      }),
      'POST /professional-clubs/180/membership/payment/verify': () => (current = membership({ status: 'video_pending', video: undefined })),
    });
    const user = userEvent.setup();
    renderPage(<JoinClubPage />, { ...PATH, auth: fakeAuth({ user: me() }) });

    await screen.findByRole('option', { name: 'تکواندو' });
    await user.selectOptions(screen.getByLabelText('رشتهٔ ورزشی'), 'taekwondo');
    await user.type(screen.getByLabelText('نام'), 'سارا');
    await user.type(screen.getByLabelText('نام خانوادگی'), 'محمدی');
    await user.click(screen.getByRole('button', { name: 'ادامه' }));

    const join = fetch.mock.calls.find(([u, i]) => String(u).endsWith('/membership') && i?.method === 'POST');
    expect(JSON.parse(String(join![1]!.body))).toEqual({ disciplineId: 'taekwondo', firstName: 'سارا', lastName: 'محمدی' });

    expect(await screen.findByText('۴۹۰٬۰۰۰ تومان')).toBeInTheDocument();
    expect(screen.getByText(/پرداخت به معنی تأیید دستاورد نیست/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /پرداخت/ }));

    // p13: the gateway callback advances the membership and lands on /payments/result; no client-side verify.
    await vi.waitFor(() => expect(goToGateway).toHaveBeenCalledWith('/api/v1/payments/mock-gateway/mock-7'));
    expect(fetch.mock.calls.some(([u]) => String(u).endsWith('/payment/verify'))).toBe(false);
    expect(screen.queryByRole('button', { name: 'پرداخت موفق (آزمایشی)' })).not.toBeInTheDocument();
  });

  it('skips the name fields when the account already has a name', async () => {
    mockFetch({
      'GET /professional-clubs/180': () => club(),
      'GET /reference/disciplines': disciplines,
      'GET /professional-clubs/180/membership': () => ({ status: 'not_registered' }),
    });
    renderPage(<JoinClubPage />, { ...PATH, auth: fakeAuth({ user: me({ firstName: 'سارا', lastName: 'محمدی' }) }) });
    expect(await screen.findByLabelText('رشتهٔ ورزشی')).toBeInTheDocument();
    expect(screen.queryByLabelText('نام')).not.toBeInTheDocument();
    expect(screen.getByText(/سارا محمدی/)).toBeInTheDocument();
  });

  it('uploads the video with progress and submits it for review', async () => {
    let current: Membership = membership({ status: 'video_pending', video: undefined });
    const fetch = mockFetch({
      'GET /professional-clubs/180': () => club(),
      'GET /reference/disciplines': disciplines,
      'GET /professional-clubs/180/membership': () => current,
      'POST /professional-clubs/180/membership/video': () => (current = membership({ status: 'under_review' })),
    });
    const urls = stubXhrUpload('v9');
    const user = userEvent.setup();
    renderPage(<JoinClubPage />, { ...PATH, auth: fakeAuth({ user: me({ firstName: 'سارا', lastName: 'محمدی' }) }) });

    const send = await screen.findByRole('button', { name: 'ارسال برای داوری' });
    expect(send).toBeDisabled();
    await user.upload(screen.getByLabelText('انتخاب ویدیو از گالری'), new File(['0123456789'], 'split.mp4', { type: 'video/mp4' }));
    expect(urls[0]).toBe('/api/v1/files?kind=video');
    expect(await screen.findByText('بارگذاری کامل شد')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'ارسال برای داوری' }));

    const post = fetch.mock.calls.find(([u]) => String(u).endsWith('/membership/video'));
    expect(JSON.parse(String(post![1]!.body))).toEqual({ fileId: 'v9' });
    expect(await screen.findByRole('heading', { name: 'ویدیو برای داوری ارسال شد' })).toBeInTheDocument();
  });

  it('rejects files over 100 MB before uploading', async () => {
    mockFetch({
      'GET /professional-clubs/180': () => club(),
      'GET /reference/disciplines': disciplines,
      'GET /professional-clubs/180/membership': () => membership({ status: 'video_pending', video: undefined }),
    });
    const urls = stubXhrUpload();
    const user = userEvent.setup();
    renderPage(<JoinClubPage />, { ...PATH, auth: fakeAuth({ user: me() }) });
    const big = new File(['x'], 'big.mp4', { type: 'video/mp4' });
    Object.defineProperty(big, 'size', { value: 101 * 1024 * 1024 });
    await user.upload(await screen.findByLabelText('انتخاب ویدیو از گالری'), big);
    expect(await screen.findByRole('alert')).toHaveTextContent('حجم ویدیو حداکثر ۱۰۰ مگابایت است.');
    expect(urls).toHaveLength(0);
  });

  it('shows the judges feedback when a correction is requested', async () => {
    mockFetch({
      'GET /professional-clubs/180': () => club(),
      'GET /reference/disciplines': disciplines,
      'GET /professional-clubs/180/membership': () =>
        membership({ status: 'correction_required', review: { decision: 'correction', feedback: 'زاویهٔ دوربین از روبه‌رو نیست.', at: '2026-11-15T08:00:00.000Z' } }),
    });
    renderPage(<JoinClubPage />, { ...PATH, auth: fakeAuth({ user: me() }) });
    expect(await screen.findByText('زاویهٔ دوربین از روبه‌رو نیست.')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'ویدیوی خود را ارسال کنید' })).toBeInTheDocument();
  });
});
