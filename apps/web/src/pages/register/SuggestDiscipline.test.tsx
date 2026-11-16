import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { apiError, fakeAuth, me, mockFetch, renderPage } from '@/test/render';
import { RegistrationWizard } from './RegistrationWizard';

const REFERENCE = {
  'GET /reference/provinces': () => [{ id: 'fars', name: 'فارس' }],
  'GET /reference/disciplines': () => [
    { id: 'taekwondo', name: 'تکواندو' },
    { id: 'wushu', name: 'ووشو' },
  ],
};

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
});
afterEach(() => vi.unstubAllGlobals());

describe('«رشتهٔ من در فهرست نیست»', () => {
  it('a coach adds their own sport and it is selected', async () => {
    const u = userEvent.setup();
    const fetch = mockFetch({ ...REFERENCE, 'POST /reference/disciplines': () => ({ id: 'd-1', name: 'پارکور', pending: true }) });
    renderPage(<RegistrationWizard />, { path: '/register?role=coach', pattern: '/register', auth: fakeAuth({ user: me() }) });
    await screen.findByRole('button', { name: 'تکواندو' });
    await u.click(screen.getByRole('button', { name: 'رشتهٔ من در فهرست نیست' }));
    await u.type(screen.getByLabelText('نام رشتهٔ ورزشی'), 'پارکور{Enter}');
    const chip = await screen.findByRole('button', { name: 'پارکور' });
    expect(chip).toHaveAttribute('aria-pressed', 'true');
    const call = fetch.mock.calls.find(([url, i]) => String(url).endsWith('/reference/disciplines') && i?.method === 'POST');
    expect(JSON.parse(String(call![1]!.body))).toEqual({ name: 'پارکور' });
  });

  it('shows the server’s message and keeps the input open when the name is refused', async () => {
    const u = userEvent.setup();
    mockFetch({ ...REFERENCE, 'POST /reference/disciplines': () => apiError(400, 'VALIDATION_ERROR', 'نام رشته فقط می‌تواند حروف داشته باشد.') });
    renderPage(<RegistrationWizard />, { path: '/register?role=coach', pattern: '/register', auth: fakeAuth({ user: me() }) });
    await screen.findByRole('button', { name: 'تکواندو' });
    await u.click(screen.getByRole('button', { name: 'رشتهٔ من در فهرست نیست' }));
    const input = screen.getByLabelText('نام رشتهٔ ورزشی');
    await u.type(input, '۱۲۳۴');
    await u.click(screen.getByRole('button', { name: 'افزودن' }));
    expect(await screen.findByText('نام رشته فقط می‌تواند حروف داشته باشد.')).toBeInTheDocument();
    expect(input).toHaveAttribute('aria-invalid', 'true');
    expect(within(document.body).queryByRole('button', { name: '۱۲۳۴' })).not.toBeInTheDocument();
  });
});
