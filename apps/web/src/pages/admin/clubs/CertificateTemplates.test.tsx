import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { club, certificate, membership, rupayiTemplate, verifyResult } from '@/features/clubs/fixtures';
import { CertificateCard } from '@/features/clubs/CertificateCard';
import { admin, authValue } from '@/pages/admin/test-utils';
import { VerifyCertificatePage } from '@/pages/clubs/VerifyCertificatePage';
import { mockFetch, renderPage } from '@/test/render';
import CertificatesAdminPage from './CertificatesAdminPage';
import CertificateTemplatesPage, { toTemplateBody } from './CertificateTemplatesPage';

const toast = vi.hoisted(() => ({ success: vi.fn(), info: vi.fn(), error: vi.fn() }));
vi.mock('sonner', async (orig) => ({ ...(await orig<typeof import('sonner')>()), toast }));
vi.setConfig({ testTimeout: 30_000 });
beforeAll(() => {
  URL.createObjectURL ??= () => 'blob:x';
  URL.revokeObjectURL ??= () => {};
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

const auth = authValue(admin);
const adminClub = { ...club(), prefixLocked: false };
const DISCIPLINES = [{ id: 'taekwondo', name: 'تکواندو' }, { id: 'wushu', name: 'ووشو' }];
const sentBody = (fetch: ReturnType<typeof mockFetch>, method: string) => {
  const c = fetch.mock.calls.find(([, i]) => i?.method === method);
  return c ? JSON.parse(String(c[1]!.body)) : undefined;
};

describe('toTemplateBody', () => {
  const draft = { preset: 'royal' as const, primaryColor: '#112233', accentColor: '#AABBCC', logo: [], heading: 'گواهی', bodyText: '', indicators: [] };
  it('maps the draft, numbering indicators by position and dropping blank units', () => {
    const r = toTemplateBody({ ...draft, indicators: [{ key: 'a', label: 'تعداد', type: 'number', unit: '' }, { key: 'b', label: 'زاویه', type: 'angle', unit: ' ' }] });
    expect(r.value?.indicators).toEqual([{ key: 'a', label: 'تعداد', type: 'number', order: 0 }, { key: 'b', label: 'زاویه', type: 'angle', order: 1 }]);
    expect(r.value?.logoFileId).toBeNull();
  });
  it('explains the first problem in Persian', () => {
    expect(toTemplateBody({ ...draft, indicators: [{ key: 'a', label: '', type: 'number', unit: '' }] }).error).toContain('شاخص ۱');
    expect(toTemplateBody({ ...draft, primaryColor: 'red' }).error).toContain('#1A2B3C');
    expect(toTemplateBody({ ...draft, heading: 'x' }).error).toContain('عنوان گواهی');
  });
});

describe('CertificateTemplatesPage', () => {
  it('creates a template with indicators and sends the typed body', async () => {
    const fetch = mockFetch({
      'GET /admin/certificate-templates': () => [],
      'GET /admin/professional-clubs': () => [adminClub],
      'GET /reference/disciplines': () => DISCIPLINES,
      'POST /admin/certificate-templates': () => rupayiTemplate(),
    });
    const user = userEvent.setup();
    renderPage(<CertificateTemplatesPage />, { path: '/admin/clubs/templates', auth });
    expect(await screen.findByText('کلوب و رشته را انتخاب کنید')).toBeInTheDocument();
    await screen.findByRole('option', { name: 'کلوب ۱۸۰ درجه‌ای‌ها' });
    await user.selectOptions(screen.getByLabelText('کلوب'), 'c180');
    await screen.findByRole('option', { name: 'تکواندو' });
    await user.selectOptions(screen.getByLabelText('رشته'), 'taekwondo');

    await user.click(await screen.findByRole('radio', { name: 'مدرن' }));
    await user.click(screen.getByRole('button', { name: /افزودن شاخص/ }));
    await user.type(screen.getByLabelText('عنوان شاخص 1'), 'تعداد روپایی موفق');
    await user.type(screen.getByLabelText('واحد شاخص 1'), 'بار');
    // The live preview already shows the indicator.
    expect(within(screen.getByRole('region', { name: 'پیش‌نمایش گواهی' })).getByText('تعداد روپایی موفق')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'ساخت قالب' }));

    await waitFor(() => expect(sentBody(fetch, 'POST')).toBeDefined());
    expect(sentBody(fetch, 'POST')).toMatchObject({
      clubId: 'c180',
      disciplineId: 'taekwondo',
      preset: 'modern',
      indicators: [{ key: 'ind1', label: 'تعداد روپایی موفق', type: 'number', unit: 'بار', order: 0 }],
    });
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith('قالب ساخته شد.'));
  });

  it('shows the validation message instead of calling the API when an indicator has no title', async () => {
    const fetch = mockFetch({
      'GET /admin/certificate-templates': () => [],
      'GET /admin/professional-clubs': () => [adminClub],
      'GET /reference/disciplines': () => DISCIPLINES,
    });
    const user = userEvent.setup();
    renderPage(<CertificateTemplatesPage />, { path: '/admin/clubs/templates', auth });
    await screen.findByRole('option', { name: 'کلوب ۱۸۰ درجه‌ای‌ها' });
    await user.selectOptions(screen.getByLabelText('کلوب'), 'c180');
    await screen.findByRole('option', { name: 'ووشو' });
    await user.selectOptions(screen.getByLabelText('رشته'), 'wushu');
    await user.click(await screen.findByRole('button', { name: /افزودن شاخص/ }));
    await user.click(screen.getByRole('button', { name: 'ساخت قالب' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('شاخص ۱');
    expect(fetch.mock.calls.some(([, i]) => i?.method === 'POST')).toBe(false);
  });

  it('edits an existing template (patch), reorders and removes indicators, and deletes it', async () => {
    const fetch = mockFetch({
      'GET /admin/certificate-templates': () => [rupayiTemplate()],
      'GET /admin/professional-clubs': () => [adminClub],
      'GET /reference/disciplines': () => DISCIPLINES,
      'PATCH /admin/certificate-templates/t1': () => rupayiTemplate(),
      'DELETE /admin/certificate-templates/t1': () => ({ ok: true }),
    });
    const user = userEvent.setup();
    renderPage(<CertificateTemplatesPage />, { path: '/admin/clubs/templates', auth });
    await user.click(await screen.findByRole('button', { name: /کلوب ۱۸۰ درجه‌ای‌ها · تکواندو/ }));
    expect(await screen.findByLabelText('عنوان شاخص 1')).toHaveValue('تعداد روپایی موفق');

    await user.click(screen.getByLabelText('پایین بردن شاخص 1'));
    expect(screen.getByLabelText('عنوان شاخص 1')).toHaveValue('زاویهٔ دوربین');
    await user.click(screen.getByLabelText('حذف شاخص 2'));
    expect(screen.queryByLabelText('عنوان شاخص 2')).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'ذخیرهٔ قالب' }));
    await waitFor(() => expect(sentBody(fetch, 'PATCH')).toBeDefined());
    expect(sentBody(fetch, 'PATCH').indicators).toEqual([{ key: 'camera_angle', label: 'زاویهٔ دوربین', type: 'angle', order: 0 }]);

    await user.click(screen.getByRole('button', { name: 'حذف قالب' }));
    const dialog = await screen.findByRole('dialog');
    await user.click(within(dialog).getByRole('button', { name: 'حذف قالب' }));
    await waitFor(() => expect(fetch.mock.calls.some(([, i]) => i?.method === 'DELETE')).toBe(true));
  });
});

describe('issuing with indicators', () => {
  it('asks for the template indicators, validates, and posts the typed values', async () => {
    const fetch = mockFetch({
      'GET /admin/club-memberships': () => ({ items: [membership({ status: 'approved' })], total: 1, page: 1, limit: 100 }),
      'GET /admin/certificate-templates': () => [rupayiTemplate()],
      'POST /admin/club-memberships/m1/certificate': () => certificate({ code: 'SK-180-0428' }),
    });
    const user = userEvent.setup();
    renderPage(<CertificatesAdminPage />, { path: '/admin/certificates', auth });
    await screen.findByText('سارا محمدی');
    await waitFor(() => expect(fetch.mock.calls.some(([u]) => String(u).includes('certificate-templates'))).toBe(true));
    await user.click(await screen.findByRole('button', { name: /صدور گواهی/ }));
    expect(fetch.mock.calls.some(([, i]) => i?.method === 'POST')).toBe(false);

    await user.type(screen.getByLabelText(/تعداد روپایی موفق/), '120');
    await user.type(screen.getByLabelText(/زاویهٔ دوربین/), '400');
    await user.click(screen.getByRole('button', { name: /صدور گواهی با این مقادیر/ }));
    expect(await screen.findByText(/باید بین ۰ تا ۳۶۰ درجه باشد/)).toBeInTheDocument();
    expect(fetch.mock.calls.some(([, i]) => i?.method === 'POST')).toBe(false);

    await user.clear(screen.getByLabelText(/زاویهٔ دوربین/));
    await user.type(screen.getByLabelText(/زاویهٔ دوربین/), '45');
    await user.click(screen.getByRole('button', { name: /صدور گواهی با این مقادیر/ }));
    await waitFor(() => expect(sentBody(fetch, 'POST')).toBeDefined());
    expect(sentBody(fetch, 'POST')).toEqual({ indicatorValues: { juggles: 120, camera_angle: 45 } });
  });

  it('issues straight away (empty values) when the discipline has no template', async () => {
    const fetch = mockFetch({
      'GET /admin/club-memberships': () => ({ items: [membership({ status: 'approved' })], total: 1, page: 1, limit: 100 }),
      'GET /admin/certificate-templates': () => [],
      'POST /admin/club-memberships/m1/certificate': () => certificate({ code: 'SK-180-0428' }),
    });
    const user = userEvent.setup();
    renderPage(<CertificatesAdminPage />, { path: '/admin/certificates', auth });
    await user.click(await screen.findByRole('button', { name: /صدور گواهی/ }));
    await waitFor(() => expect(sentBody(fetch, 'POST')).toEqual({ indicatorValues: {} }));
  });
});

describe('certificate rendering', () => {
  const themed = certificate({
    theme: { preset: 'royal', primaryColor: '#0F5132', accentColor: '#F59E0B', heading: 'گواهی رسمی روپایی' },
    indicators: [
      { key: 'juggles', label: 'تعداد روپایی موفق', type: 'number', unit: 'بار', value: 120 },
      { key: 'camera_angle', label: 'زاویهٔ دوربین', type: 'angle', value: 45 },
      { key: 'note', label: 'توضیح داور', type: 'text', value: 'پایدار' },
    ],
  });

  it.each(['classic', 'royal', 'modern'] as const)('%s preset shows heading, holder, indicators and the QR', (preset) => {
    const { container } = renderPage(<CertificateCard cert={{ ...themed, theme: { ...themed.theme!, preset } }} />, { path: '/' });
    expect(container.querySelector(`[data-preset="${preset}"]`)).not.toBeNull();
    expect(screen.getByText('گواهی رسمی روپایی')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'سارا محمدی' })).toBeInTheDocument();
    expect(screen.getByText('۱۲۰ بار')).toBeInTheDocument();
    expect(screen.getByText('۴۵°')).toBeInTheDocument();
    expect(screen.getByText('پایدار')).toBeInTheDocument();
    expect(screen.getByText('تعداد روپایی موفق')).toBeInTheDocument();
  });

  it('an old certificate without a theme keeps the classic look and no indicator section', () => {
    const { container } = renderPage(<CertificateCard cert={certificate()} />, { path: '/' });
    expect(container.querySelector('[data-preset="classic"]')).not.toBeNull();
    expect(screen.getByText('گواهی رسمی دستاورد')).toBeInTheDocument();
    expect(screen.queryByRole('list', { name: 'شاخص‌های ثبت‌شده' })).toBeNull();
  });

  it('the public verify page lists the indicators', async () => {
    mockFetch({ 'GET /verify/SK-180-0427': () => verifyResult({ indicators: themed.indicators }) });
    renderPage(<VerifyCertificatePage />, { path: '/verify-certificate/SK-180-0427', pattern: '/verify-certificate/:code?' });
    expect(await screen.findByText('شاخص‌های ثبت‌شده', { selector: 'h2' })).toBeInTheDocument();
    expect(screen.getByText('۱۲۰ بار')).toBeInTheDocument();
    expect(screen.getByText('۴۵°')).toBeInTheDocument();
  });
});
