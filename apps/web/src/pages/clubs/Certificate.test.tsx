import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { certificate, verifyResult } from '@/features/clubs/fixtures';
import { apiError, fakeAuth, me, mockFetch, renderPage } from '@/test/render';
import { CertificatePage } from './CertificatePage';
import { VerifyCertificatePage } from './VerifyCertificatePage';

afterEach(() => vi.unstubAllGlobals());

describe('CertificatePage', () => {
  it('renders the official certificate with a client-side QR and prints it', async () => {
    mockFetch({ 'GET /certificates/SK-180-0427': () => certificate() });
    const print = vi.fn();
    vi.stubGlobal('print', print);
    const user = userEvent.setup();
    const { container } = renderPage(<CertificatePage />, {
      path: '/certificates/SK-180-0427',
      pattern: '/certificates/:code',
      auth: fakeAuth({ user: me() }),
    });
    expect(await screen.findByRole('heading', { name: 'سارا محمدی' })).toBeInTheDocument();
    expect(screen.getByText('گواهی رسمی دستاورد')).toBeInTheDocument();
    expect(screen.getAllByText('SK-180-0427').length).toBeGreaterThan(0);
    expect(screen.getByText('تکواندو')).toBeInTheDocument();
    await waitFor(() => expect(container.querySelector('[data-testid="qr"] img')).not.toBeNull());
    await user.click(screen.getByRole('button', { name: /چاپ یا ذخیرهٔ PDF/ }));
    expect(print).toHaveBeenCalled();
    expect(screen.getByRole('link', { name: /صفحهٔ استعلام/ })).toHaveAttribute('href', '/verify-certificate/SK-180-0427');
  });

  it('marks a revoked certificate', async () => {
    mockFetch({ 'GET /certificates/SK-180-0427': () => certificate({ status: 'revoked', revokedAt: '2026-11-25T08:00:00.000Z' }) });
    renderPage(<CertificatePage />, { path: '/certificates/SK-180-0427', pattern: '/certificates/:code', auth: fakeAuth({ user: me() }) });
    expect(await screen.findByText(/این گواهی باطل شده است/)).toBeInTheDocument();
  });
});

describe('VerifyCertificatePage (public)', () => {
  it('normalises the typed code and opens its result', async () => {
    mockFetch({ 'GET /verify/SK-180-0427': () => verifyResult() });
    const user = userEvent.setup();
    renderPage(<VerifyCertificatePage />, { path: '/verify-certificate', pattern: '/verify-certificate/:code?' });
    await user.type(screen.getByLabelText('شمارهٔ گواهی'), 'sk-۱۸۰-۰۴۲۷');
    await user.click(screen.getByRole('button', { name: 'استعلام' }));
    expect(await screen.findByText('این گواهی معتبر است')).toBeInTheDocument();
    expect(screen.getByText('سارا محمدی')).toBeInTheDocument();
    expect(screen.getByText('کلوب ۱۸۰ درجه‌ای‌ها')).toBeInTheDocument();
    expect(screen.getByText(/کد ملی در استعلام عمومی نمایش داده نمی‌شود/)).toBeInTheDocument();
  });

  it('rejects a malformed code without calling the API', async () => {
    const fetch = mockFetch({});
    const user = userEvent.setup();
    renderPage(<VerifyCertificatePage />, { path: '/verify-certificate', pattern: '/verify-certificate/:code?' });
    await user.type(screen.getByLabelText('شمارهٔ گواهی'), 'hello');
    await user.click(screen.getByRole('button', { name: 'استعلام' }));
    expect(await screen.findByText('شمارهٔ گواهی را به شکل SK-180-0427 وارد کنید.')).toBeInTheDocument();
    expect(fetch).not.toHaveBeenCalled();
  });

  it('shows a revoked certificate as not valid', async () => {
    mockFetch({ 'GET /verify/SK-180-0427': () => verifyResult({ valid: false, status: 'revoked' }) });
    renderPage(<VerifyCertificatePage />, { path: '/verify-certificate/SK-180-0427', pattern: '/verify-certificate/:code?' });
    expect(await screen.findByText('این گواهی باطل شده است')).toBeInTheDocument();
    expect(screen.queryByText('این گواهی معتبر است')).not.toBeInTheDocument();
  });

  it('says when no certificate has the number', async () => {
    mockFetch({ 'GET /verify/SK-180-9999': () => apiError(404, 'CERTIFICATE_NOT_FOUND', 'گواهی با این شماره یافت نشد.') });
    renderPage(<VerifyCertificatePage />, { path: '/verify-certificate/SK-180-9999', pattern: '/verify-certificate/:code?' });
    expect(await screen.findByText('گواهی با این شماره یافت نشد.')).toBeInTheDocument();
  });
});
