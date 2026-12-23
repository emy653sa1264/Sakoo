import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { AuthContext } from '@/lib/auth';
import { NAV, PUBLIC_NAV } from '@/lib/nav';
import { routes } from '@/routes/router';
import { apiError, fakeAuth, me, mockFetch } from '@/test/render';

afterEach(() => vi.unstubAllGlobals());

const card = (o = {}) => ({
  id: 'c1', title: 'جام تکواندو فارس', sportId: 'taekwondo', provinceId: 'p', cityId: 'c', venue: 'سالن آزادی', eventDate: '2027-01-20', eventEndDate: '2027-01-20',
  registrationDeadline: '2027-01-10T20:00:00.000Z', capacity: 16, registeredCount: 4, fee: 300000, status: 'registration_open', registrationOpen: true, format: 'auto', weightModel: 'fixed', ...o,
});
const detail = (o = {}) => ({
  ...card(), organizerName: 'باشگاه الف', description: 'توضیحات', genders: ['male', 'female'],
  ageGroups: [{ key: 'junior', name: 'نوجوانان', minAge: 12, maxAge: 17 }],
  weightClasses: [{ key: 'u55', name: 'زیر ۵۵', gender: 'any', ageGroup: 'junior', maxWeight: 55 }],
  rules: { weightModel: 'fixed', splitBySkill: false }, resultsPublished: false, createdAt: '2026-11-01T00:00:00Z', ...o,
});
const ref = { 'GET /reference/disciplines': () => [{ id: 'taekwondo', name: 'تکواندو' }], 'GET /reference/provinces': () => [] };

function renderAt(path: string, user = fakeAuth()) {
  const router = createMemoryRouter(routes, { initialEntries: [path] });
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <AuthContext.Provider value={user}>
        <RouterProvider router={router} />
      </AuthContext.Provider>
    </QueryClientProvider>,
  );
  return router;
}
const student = () => fakeAuth({ user: me({ roles: [{ role: 'student', status: 'approved' }], activeRole: 'student' }) });
const posts = (fetch: ReturnType<typeof mockFetch>) => fetch.mock.calls.filter((c) => (c[1] as RequestInit | undefined)?.method === 'POST');

describe('competitions list', () => {
  it('renders real cards and no coming-soon content', async () => {
    mockFetch({ ...ref, 'GET /competitions': () => ({ items: [card()], total: 1, page: 1, pageSize: 12 }) });
    renderAt('/competitions');
    expect(await screen.findByText('جام تکواندو فارس')).toBeInTheDocument();
    expect(screen.getByText('سالن آزادی')).toBeInTheDocument();
    expect(screen.queryByText('به‌زودی')).not.toBeInTheDocument();
  });

  it('status filter sends the status to the API', async () => {
    const fetch = mockFetch({ ...ref, 'GET /competitions': () => ({ items: [], total: 0, page: 1, pageSize: 12 }) });
    renderAt('/competitions');
    await userEvent.click(await screen.findByRole('button', { name: 'در حال برگزاری' }));
    await waitFor(() => expect(fetch.mock.calls.some((c) => String(c[0]).includes('status=in_progress'))).toBe(true));
    expect(await screen.findByText('مسابقه‌ای پیدا نشد')).toBeInTheDocument();
  });

  it('unknown /competitions/x/y falls back to not-found', async () => {
    mockFetch({});
    renderAt('/competitions/x/y');
    expect(await screen.findByText('صفحه پیدا نشد')).toBeInTheDocument();
  });
});

describe('competition detail', () => {
  it('shows info, fee, categories and a register link when open', async () => {
    mockFetch({ 'GET /competitions/c1': () => detail(), ...ref });
    renderAt('/competitions/c1');
    expect(await screen.findByRole('heading', { name: /جام تکواندو فارس/ })).toBeInTheDocument();
    expect(screen.getByText('۳۰۰٬۰۰۰ تومان')).toBeInTheDocument();
    expect(screen.getByText('زیر ۵۵')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'ثبت‌نام در مسابقه' })).toHaveAttribute('href', '/competitions/c1/register');
  });

  it('shows the published bracket and standings', async () => {
    mockFetch({
      ...ref,
      'GET /competitions/c1': () => detail({ status: 'finished', registrationOpen: false, resultsPublished: true }),
      'GET /competitions/c1/brackets': () => [{
        id: 'b1', competitionId: 'c1', categoryId: 'k', categoryLabel: 'نوجوانان · زیر ۵۵', format: 'single_elimination', size: 2, rounds: 1, byes: 0, generationVersion: 1, status: 'active', stale: false, complete: true, generatedAt: '',
        matches: [{ id: 'm1', bracketId: 'b1', categoryId: 'k', round: 1, number: 1, one: { registrationId: 'r1', athleteName: 'علی' }, two: { registrationId: 'r2', athleteName: 'رضا' }, bye: false, status: 'confirmed', winner: 'one', scoreOne: 5, scoreTwo: 2, corrections: 0 }],
      }],
      'GET /competitions/c1/standings': () => [{ categoryId: 'k', categoryLabel: 'نوجوانان · زیر ۵۵', complete: true, places: [{ rank: 1, participant: { registrationId: 'r1', athleteName: 'علی' } }] }],
    });
    renderAt('/competitions/c1');
    expect(await screen.findByTestId('match')).toBeInTheDocument();
    expect(await screen.findByText('قهرمان')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'ثبت‌نام در مسابقه' })).not.toBeInTheDocument();
  });

  it('shows not-found for a missing competition', async () => {
    mockFetch({ 'GET /competitions/zz': () => apiError(404, 'COMPETITION_NOT_FOUND', 'پیدا نشد') });
    renderAt('/competitions/zz');
    expect(await screen.findByText('مسابقه پیدا نشد')).toBeInTheDocument();
  });
});

describe('registration', () => {
  const base = { ...ref, 'GET /competitions/c1': () => detail(), 'GET /wallet': () => ({ balance: 1000000, entries: [] }) };

  it('anonymous visitors are sent to login', async () => {
    mockFetch(base);
    const router = renderAt('/competitions/c1/register');
    await waitFor(() => expect(router.state.location.pathname).toBe('/login'));
  });

  it('previews the category and registers with the wallet', async () => {
    const fetch = mockFetch({ ...base, 'POST /competitions/c1/register': () => ({ registration: { id: 'r1' } }), 'GET /competitions/cards/mine': () => [] });
    const router = renderAt('/competitions/c1/register', student());
    await userEvent.type(await screen.findByLabelText(/^تاریخ تولد/), '1390/12/11');
    await userEvent.selectOptions(screen.getByLabelText(/جنسیت/), 'male');
    await userEvent.type(screen.getByLabelText(/وزن اعلامی/), '50');
    expect(await screen.findByText(/دستهٔ شما: نوجوانان/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: /پرداخت .* و ثبت‌نام/ }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/competitions/cards'));
    expect(JSON.parse((posts(fetch)[0][1] as RequestInit).body as string)).toMatchObject({ birthDate: '2012-03-01', gender: 'male', declaredWeight: 50, payWith: 'wallet' });
  });

  it('blocks an ineligible weight with the engine message', async () => {
    mockFetch(base);
    renderAt('/competitions/c1/register', student());
    await userEvent.type(await screen.findByLabelText(/^تاریخ تولد/), '1390/12/11');
    await userEvent.selectOptions(screen.getByLabelText(/جنسیت/), 'male');
    await userEvent.type(screen.getByLabelText(/وزن اعلامی/), '80');
    expect(await screen.findByText(/دسته‌های وزنی/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /پرداخت .* و ثبت‌نام/ })).toBeDisabled();
  });

  it('a parent picks a linked child and sends athleteId', async () => {
    const fetch = mockFetch({
      ...base,
      'GET /parent/children': () => [{ id: 'kid1', name: 'سارا', coaches: [] }],
      'POST /competitions/c1/register': () => ({ registration: { id: 'r1' } }),
      'GET /competitions/cards/mine': () => [],
    });
    renderAt('/competitions/c1/register', fakeAuth({ user: me({ roles: [{ role: 'parent', status: 'approved' }], activeRole: 'parent' }) }));
    await userEvent.selectOptions(await screen.findByLabelText(/فرزند/), 'kid1');
    await userEvent.type(screen.getByLabelText(/^تاریخ تولد/), '1390/12/11');
    await userEvent.selectOptions(screen.getByLabelText(/جنسیت/), 'female');
    await userEvent.type(screen.getByLabelText(/وزن اعلامی/), '50');
    await userEvent.click(screen.getByRole('button', { name: /پرداخت .* و ثبت‌نام/ }));
    await waitFor(() => expect(posts(fetch).length).toBe(1));
    expect(JSON.parse((posts(fetch)[0][1] as RequestInit).body as string).athleteId).toBe('kid1');
  });
});

const reg = (o = {}) => ({ id: 'r1', competitionId: 'c1', competitionTitle: 'جام تکواندو فارس', eventDate: '2027-01-20', athleteId: 'u', athleteName: 'علی', payerId: 'u', birthDate: '2012-03-01', gender: 'male', declaredWeight: 50, status: 'registered', paymentStatus: 'paid', fee: 300000, eligibility: 'eligible', createdAt: '', ...o });

describe('my registrations, cards, verify', () => {
  it('lists registrations and cancels one', async () => {
    const fetch = mockFetch({
      'GET /competitions/registrations/mine': () => [reg()],
      'POST /competitions/registrations/r1/cancel': () => reg({ status: 'cancelled', paymentStatus: 'refunded', refundAmount: 300000 }),
    });
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    renderAt('/competitions/my', student());
    expect(await screen.findByText('جام تکواندو فارس')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'لغو ثبت‌نام' }));
    await waitFor(() => expect(posts(fetch).length).toBe(1));
  });

  it('shows a held registration with pay actions', async () => {
    mockFetch({ 'GET /competitions/registrations/mine': () => [reg({ status: 'pending_payment', paymentStatus: 'unpaid' })] });
    renderAt('/competitions/my', student());
    expect(await screen.findByRole('button', { name: 'پرداخت از کیف پول' })).toBeInTheDocument();
  });

  it('shows the digital card with its code', async () => {
    mockFetch({ 'GET /competitions/cards/mine': () => [{ code: 'ABC123', qrPayload: 'https://x/competitions/verify/ABC123', status: 'active', competitionId: 'c1', competitionTitle: 'جام', eventDate: '2027-01-20', venue: 'س', athleteName: 'علی', bibNumber: 7, issuedAt: '' }] });
    renderAt('/competitions/cards', student());
    expect(await screen.findByText('ABC123')).toBeInTheDocument();
    expect(screen.getByTestId('qr')).toBeInTheDocument();
  });

  it('verify page shows a valid card', async () => {
    mockFetch({ 'GET /public/competition-cards/OK1': () => ({ valid: true, name: 'علی', competition: 'جام', result: { rank: 1, label: 'قهرمان' } }) });
    renderAt('/competitions/verify/OK1');
    expect(await screen.findByText('کارت معتبر است')).toBeInTheDocument();
    expect(screen.getByText('قهرمان')).toBeInTheDocument();
  });
  it('verify page flags an unknown code', async () => {
    mockFetch({ 'GET /public/competition-cards/BAD': () => ({ valid: false }) });
    renderAt('/competitions/verify/BAD');
    expect(await screen.findByText('کارت نامعتبر است')).toBeInTheDocument();
  });
});

describe('competitions navigation', () => {
  it('every role menu and the public header link to /competitions without a soon pill', () => {
    for (const [role, items] of Object.entries(NAV)) {
      expect(items.some((i) => i.to === '/competitions' && i.label === 'مسابقات'), role).toBe(true);
    }
    const pub = PUBLIC_NAV.find((i) => i.to === '/competitions');
    expect(pub?.label).toBe('مسابقات');
    expect(pub?.soon).toBeFalsy();
  });
});

describe('referee', () => {
  it('lists playable matches with result entry', async () => {
    mockFetch({ 'GET /competitions/refereeing': () => [{ id: 'm1', bracketId: 'b', categoryId: 'k', round: 1, number: 1, one: { registrationId: 'a', athleteName: 'علی' }, two: { registrationId: 'b', athleteName: 'رضا' }, bye: false, status: 'ready', corrections: 0, competitionId: 'c1', competitionTitle: 'جام', categoryLabel: 'آزاد' }] });
    renderAt('/competitions/refereeing', student());
    expect(await screen.findByRole('button', { name: 'ثبت نتیجه' })).toBeInTheDocument();
  });
});
