import type { ConsentRequestDto, MyConsentDto } from '@seko/shared';
import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { api } from '@/lib/api';
import { apiError, fakeAuth, me, mockFetch, renderPage } from '@/test/render';
import { ConsentPrompt } from './ConsentPrompt';
import { MyConsentCard } from './MyConsentCard';
import { ParentApprovals } from './ParentApprovals';

afterEach(() => vi.unstubAllGlobals());

const request = (over: Partial<ConsentRequestDto> = {}): ConsentRequestDto => ({
  id: 'r1',
  kind: 'booking',
  title: 'سالن آزادی، ۱۸:۰۰',
  amount: 300_000,
  status: 'pending',
  link: '/spaces/s1',
  askedAt: '2026-11-16T06:00:00.000Z',
  child: { id: 'c1', name: 'سارا محمدی' },
  ...over,
});
const mine = (over: Partial<MyConsentDto> = {}): MyConsentDto => ({ birthDate: '2015-01-01', minor: true, needsBirthDate: false, hasParent: true, requests: [], ...over });
const auth = fakeAuth({ user: me({ roles: [{ role: 'student', status: 'approved' }] }) });

describe('MyConsentCard', () => {
  it('asks for a missing birth date and saves it', async () => {
    let posted: unknown;
    mockFetch({
      'GET /consent/me': () => mine({ birthDate: undefined, minor: false, needsBirthDate: true }),
      'POST /consent/birth-date': (b) => ((posted = b), mine({ hasParent: false })),
    });
    renderPage(<MyConsentCard />, { path: '/student', auth });
    await userEvent.click(await screen.findByRole('button', { name: 'ثبت تاریخ تولد' }));
    expect(screen.getByText('تاریخ تولد را کامل وارد کنید.')).toBeInTheDocument();
    await userEvent.type(screen.getByLabelText('تاریخ تولد'), '1392/04/07');
    await userEvent.click(screen.getByRole('button', { name: 'ثبت تاریخ تولد' }));
    await waitFor(() => expect(posted).toEqual({ birthDate: '2013-06-28' }));
    // A child without a linked parent is sent to link one.
    expect(await screen.findByRole('link', { name: 'ساخت کد اتصال والدین' })).toHaveAttribute('href', '/student/link-parent');
  });

  it('lets the child continue an approved request and stays hidden for adults', async () => {
    mockFetch({ 'GET /consent/me': () => mine({ requests: [request({ status: 'approved' }), request({ id: 'r2', title: 'خرید', status: 'pending' })] }) });
    const view = renderPage(<MyConsentCard />, { path: '/student', auth });
    expect(await screen.findByRole('link', { name: 'ادامه' })).toHaveAttribute('href', '/spaces/s1');
    expect(screen.getAllByRole('link')).toHaveLength(1);
    view.unmount();

    const fetch = mockFetch({ 'GET /consent/me': () => mine({ minor: false }) });
    const { container } = renderPage(<MyConsentCard />, { path: '/student', auth });
    await waitFor(() => expect(fetch).toHaveBeenCalled());
    expect(container).toBeEmptyDOMElement();
  });
});

describe('ParentApprovals', () => {
  it('approves a request and moves it to the history', async () => {
    let status: ConsentRequestDto['status'] = 'pending';
    const bodies: unknown[] = [];
    mockFetch({
      'GET /parent/consents': () => ({ items: [request({ status })] }),
      'POST /parent/consents/r1': (b) => (bodies.push(b), (status = 'approved'), request({ status })),
    });
    renderPage(<ParentApprovals />, { path: '/parent/consents' });
    const item = (await screen.findByText('سالن آزادی، ۱۸:۰۰')).closest('li')!;
    expect(within(item).getByText(/سارا محمدی/)).toBeInTheDocument();
    await userEvent.click(within(item).getByRole('button', { name: /^اجازه می‌دهم/ }));
    expect(await screen.findByText('تصمیم‌های قبلی')).toBeInTheDocument();
    expect(bodies).toEqual([{ approve: true }]);
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });

  it('is hidden on the home page when nothing waits', async () => {
    const fetch = mockFetch({ 'GET /parent/consents': () => ({ items: [request({ status: 'used' })] }) });
    const { container } = renderPage(<ParentApprovals hideEmpty />, { path: '/parent' });
    await waitFor(() => expect(fetch).toHaveBeenCalled());
    expect(container).toBeEmptyDOMElement();
  });
});

describe('ConsentPrompt', () => {
  it('opens when a payment needs a parent and leads to linking one', async () => {
    mockFetch({ 'POST /x': () => apiError(403, 'GUARDIAN_REQUIRED', 'ابتدا حساب والدین را وصل کنید.') });
    const go = vi.fn();
    renderPage(<ConsentPrompt go={go} />, { path: '/x', auth });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    await act(() => api('/x', { method: 'POST' }).catch(() => undefined));
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText('ابتدا حساب والدین را وصل کنید.')).toBeInTheDocument();
    await userEvent.click(within(dialog).getByRole('button', { name: 'ساخت کد اتصال والدین' }));
    expect(go).toHaveBeenCalledWith('/student/link-parent');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('asks an account without a birth date for it, and ignores other errors', async () => {
    mockFetch({
      'POST /x': () => apiError(403, 'BIRTH_DATE_REQUIRED', 'تاریخ تولد لازم است.'),
      'POST /y': () => apiError(403, 'FORBIDDEN', 'دسترسی ندارید.'),
      'POST /consent/birth-date': () => mine({ minor: false }),
    });
    renderPage(<ConsentPrompt go={vi.fn()} />, { path: '/x', auth });
    await act(() => api('/y', { method: 'POST' }).catch(() => undefined));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    await act(() => api('/x', { method: 'POST' }).catch(() => undefined));
    await userEvent.type(await screen.findByLabelText('تاریخ تولد'), '1370/01/01');
    await userEvent.click(screen.getByRole('button', { name: 'ثبت تاریخ تولد' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });
});
