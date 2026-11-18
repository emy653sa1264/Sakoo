import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { membership, membershipDetail } from '@/features/clubs/fixtures';
import type { Judge, MembershipDetail } from '@/features/clubs/types';
import { admin, authValue } from '@/pages/admin/test-utils';
import { mockFetch, renderPage } from '@/test/render';
import AppealsAdminPage from './AppealsAdminPage';
import ClubReviewPage from './ClubReviewPage';
import JudgesAdminPage from './JudgesAdminPage';

beforeAll(() => {
  URL.createObjectURL ??= () => 'blob:video';
  URL.revokeObjectURL ??= () => {};
});
afterEach(() => vi.unstubAllGlobals());

const auth = authValue(admin);
const video = () => new Response('mp4', { status: 200, headers: { 'Content-Type': 'video/mp4' } });
const judge = (id: string, name: string, over: Partial<Judge> = {}): Judge => ({ id, name, active: true, effectiveFee: 0, ...over });
const JUDGES = [judge('j1', 'داور اول'), judge('j2', 'داور دوم'), judge('j3', 'داور سوم'), judge('j4', 'داور غیرفعال', { active: false })];
const panel = (over: Partial<NonNullable<MembershipDetail['judging']>> = {}) => ({
  assignedAt: '2026-11-15T08:00:00.000Z',
  judges: [
    { judgeId: 'j1', name: 'داور اول' },
    { judgeId: 'j2', name: 'داور دوم' },
    { judgeId: 'j3', name: 'داور سوم' },
  ],
  ...over,
});

describe('judges panel on the review page', () => {
  it('assigns exactly three distinct active judges', async () => {
    let current = membershipDetail();
    const fetch = mockFetch({
      'GET /admin/club-memberships/m1': () => current,
      'GET /admin/club-judges': () => JUDGES,
      'GET /files/v1': video,
      'PUT /admin/club-memberships/m1/judges': () => (current = { ...current, judging: panel() }),
    });
    const user = userEvent.setup();
    renderPage(<ClubReviewPage />, { path: '/admin/clubs/m1', pattern: '/admin/clubs/:id', auth });
    const assign = await screen.findByRole('button', { name: 'تعیین داوران' });
    expect(assign).toBeDisabled();
    expect(within(await screen.findByLabelText('داور اول')).queryByText('داور غیرفعال')).not.toBeInTheDocument();
    await user.selectOptions(screen.getByLabelText('داور اول'), 'j1');
    await user.selectOptions(screen.getByLabelText('داور دوم'), 'j2');
    expect(assign).toBeDisabled();
    await user.selectOptions(screen.getByLabelText('داور سوم'), 'j3');
    await user.click(assign);
    const call = fetch.mock.calls.find(([u, i]) => String(u).endsWith('/judges') && i?.method === 'PUT');
    expect(JSON.parse(String(call![1]!.body))).toEqual({ judgeIds: ['j1', 'j2', 'j3'] });
    expect(await screen.findByText('هیئت داوران')).toBeInTheDocument();
    // with a panel the single-admin decision form is gone
    expect(screen.queryByRole('button', { name: 'تأیید' })).not.toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: 'ثبت ارزیابی' })).toHaveLength(3);
  });

  it('records an evaluation, then approves it (fee shown) and rejects another with a reason', async () => {
    let current = membershipDetail({ judging: panel() });
    const fetch = mockFetch({
      'GET /admin/club-memberships/m1': () => current,
      'GET /admin/club-judges': () => JUDGES,
      'GET /files/v1': video,
      'POST /admin/club-memberships/m1/judges/j1/evaluation': (b) => {
        const body = b as { decision: 'approve'; scores: object };
        current = { ...current, judging: panel({ judges: [{ judgeId: 'j1', name: 'داور اول', evaluation: { ...body, at: '2026-11-16T08:00:00.000Z' } }, ...panel().judges.slice(1)] }) };
        return current;
      },
      'POST /admin/club-memberships/m1/judges/j1/approval': () => {
        const j1 = current.judging!.judges[0]!;
        current = {
          ...current,
          judging: panel({ judges: [{ ...j1, approval: { status: 'approved', at: '2026-11-16T09:00:00.000Z', fee: 80000, feeStatus: 'paid' } }, ...panel().judges.slice(1)] }),
        };
        return current;
      },
    });
    const user = userEvent.setup();
    renderPage(<ClubReviewPage />, { path: '/admin/clubs/m1', pattern: '/admin/clubs/:id', auth });
    const rows = await screen.findAllByRole('listitem').then((l) => l.filter((li) => li.textContent?.includes('داور ')));
    await user.click(within(rows[0]!).getByRole('button', { name: 'ثبت ارزیابی' }));
    await user.type(screen.getByLabelText('زاویه (از ۱۰)'), '9');
    await user.type(screen.getByLabelText('پایداری (از ۱۰)'), '8');
    await user.type(screen.getByLabelText('اجرای بدون کمک (از ۱۰)'), '9');
    await user.click(screen.getByRole('button', { name: 'ذخیرهٔ ارزیابی' }));
    const ev = fetch.mock.calls.find(([u]) => String(u).endsWith('/j1/evaluation'));
    expect(JSON.parse(String(ev![1]!.body))).toEqual({ decision: 'approve', scores: { angle: 9, stability: 8, unassisted: 9 } });

    await user.click(await screen.findByRole('button', { name: /تأیید ارزیابی داور اول/ }));
    expect(await screen.findByText('ارزیابی تأیید شد')).toBeInTheDocument();
    expect(screen.getByText(/به کیف پول داور واریز شد/)).toBeInTheDocument();
  });

  it('requires a reason to reject an evaluation', async () => {
    const detail = membershipDetail({
      judging: panel({ judges: [{ judgeId: 'j1', name: 'داور اول', evaluation: { decision: 'reject', feedback: 'زاویه کامل نیست.', at: '2026-11-16T08:00:00.000Z' } }, ...panel().judges.slice(1)] }),
    });
    const fetch = mockFetch({ 'GET /admin/club-memberships/m1': () => detail, 'GET /admin/club-judges': () => JUDGES, 'GET /files/v1': video });
    const user = userEvent.setup();
    renderPage(<ClubReviewPage />, { path: '/admin/clubs/m1', pattern: '/admin/clubs/:id', auth });
    await user.click(await screen.findByRole('button', { name: /رد ارزیابی داور اول/ }));
    await user.type(screen.getByLabelText('دلیل رد ارزیابی'), 'کوتاه');
    await user.click(screen.getByRole('button', { name: 'ثبت رد ارزیابی' }));
    expect(await screen.findByText('دلیل را حداقل در ۱۰ کاراکتر بنویسید.')).toBeInTheDocument();
    expect(fetch.mock.calls.some(([u]) => String(u).endsWith('/approval'))).toBe(false);
  });
});

describe('appeal decision', () => {
  it('shows a pending appeal and denies it with a reason', async () => {
    let current = membershipDetail({
      status: 'rejected',
      judging: panel({ outcome: 'rejected' }),
      appeal: { status: 'pending', reason: 'استاندارد را رعایت کرده‌ام.', filedAt: '2026-11-16T08:00:00.000Z' },
    });
    const fetch = mockFetch({
      'GET /admin/club-memberships/m1': () => current,
      'GET /files/v1': video,
      'POST /admin/club-memberships/m1/appeal/decision': (b) => {
        const body = b as { decision: string; note: string };
        current = { ...current, status: 'video_pending', appeal: { ...current.appeal!, status: 'denied', decisionNote: body.note } };
        return current;
      },
    });
    const user = userEvent.setup();
    renderPage(<ClubReviewPage />, { path: '/admin/clubs/m1', pattern: '/admin/clubs/:id', auth });
    expect(await screen.findByText('استاندارد را رعایت کرده‌ام.')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'رد اعتراض' }));
    expect(await screen.findByText('دلیل را حداقل در ۱۰ کاراکتر بنویسید.')).toBeInTheDocument();
    await user.type(screen.getByLabelText('پاسخ به هنرجو'), 'ویدیو استاندارد را رعایت نمی‌کند.');
    await user.click(screen.getByRole('button', { name: 'رد اعتراض' }));
    const call = fetch.mock.calls.find(([u]) => String(u).endsWith('/appeal/decision'));
    expect(JSON.parse(String(call![1]!.body))).toEqual({ decision: 'deny', note: 'ویدیو استاندارد را رعایت نمی‌کند.' });
    expect(await screen.findByText('رد شد', { selector: 'span' })).toBeInTheDocument();
  });

  it('upholds without needing a reason', async () => {
    let current = membershipDetail({ status: 'rejected', appeal: { status: 'pending', reason: 'استاندارد را رعایت کرده‌ام.', filedAt: '2026-11-16T08:00:00.000Z' } });
    const fetch = mockFetch({
      'GET /admin/club-memberships/m1': () => current,
      'GET /files/v1': video,
      'POST /admin/club-memberships/m1/appeal/decision': () => (current = { ...current, status: 'approved', appeal: { ...current.appeal!, status: 'upheld' } }),
    });
    const user = userEvent.setup();
    renderPage(<ClubReviewPage />, { path: '/admin/clubs/m1', pattern: '/admin/clubs/:id', auth });
    await user.click(await screen.findByRole('button', { name: 'پذیرش اعتراض' }));
    const call = fetch.mock.calls.find(([u]) => String(u).endsWith('/appeal/decision'));
    expect(JSON.parse(String(call![1]!.body))).toEqual({ decision: 'uphold' });
    expect(await screen.findByRole('button', { name: /صدور گواهی/ })).toBeInTheDocument();
  });
});

describe('AppealsAdminPage', () => {
  it('lists pending appeals linking to the review page', async () => {
    const fetch = mockFetch({
      'GET /admin/club-memberships': () => ({
        items: [membership({ status: 'rejected', appeal: { status: 'pending', reason: 'x'.repeat(12), filedAt: new Date().toISOString() } })],
        total: 1,
        page: 1,
        limit: 50,
      }),
    });
    renderPage(<AppealsAdminPage />, { path: '/admin/clubs/appeals', auth });
    expect(await screen.findByRole('link', { name: /سارا محمدی/ })).toHaveAttribute('href', '/admin/clubs/m1');
    expect(new URL(String(fetch.mock.calls[0]![0]), 'http://x').searchParams.get('appeal')).toBe('pending');
  });
});

describe('JudgesAdminPage', () => {
  it('edits the default fee and a judge override / linked account, and adds a judge', async () => {
    const fetch = mockFetch({
      'GET /admin/club-judges': () => [judge('j1', 'داور اول', { effectiveFee: 50000 })],
      'GET /admin/club-judge-settings': () => ({ defaultFee: 50000 }),
      'PATCH /admin/club-judge-settings': (b) => b,
      'PATCH /admin/club-judges/j1': () => judge('j1', 'داور اول'),
      'POST /admin/club-judges': () => judge('j9', 'داور نو'),
    });
    const user = userEvent.setup();
    renderPage(<JudgesAdminPage />, { path: '/admin/clubs/judges', auth });
    const def = await screen.findByLabelText('مبلغ پیش‌فرض (تومان)');
    await vi.waitFor(() => expect(def).toHaveValue('50000'));
    await user.clear(def);
    await user.type(def, '۷۰۰۰۰');
    await user.click(screen.getByRole('button', { name: 'ذخیرهٔ مبلغ پیش‌فرض' }));
    await vi.waitFor(() =>
      expect(fetch.mock.calls.some(([u, i]) => String(u).endsWith('/club-judge-settings') && i?.method === 'PATCH' && JSON.parse(String(i.body)).defaultFee === 70000)).toBe(true),
    );

    await user.type(await screen.findByLabelText('مبلغ اختصاصی داور اول (تومان)'), '80000');
    await user.type(screen.getByLabelText('موبایل حساب داور اول (اختیاری)'), '09123333333');
    await user.click(screen.getByRole('button', { name: 'ذخیرهٔ داور اول' }));
    const patch = fetch.mock.calls.find(([u, i]) => String(u).endsWith('/club-judges/j1') && i?.method === 'PATCH');
    expect(JSON.parse(String(patch![1]!.body))).toEqual({ fee: 80000, mobile: '09123333333' });

    await user.type(screen.getByLabelText('نام داور'), 'داور نو');
    await user.click(screen.getByRole('button', { name: 'افزودن داور' }));
    const post = fetch.mock.calls.find(([u, i]) => String(u).endsWith('/club-judges') && i?.method === 'POST');
    expect(JSON.parse(String(post![1]!.body))).toEqual({ name: 'داور نو' });
  });
});
