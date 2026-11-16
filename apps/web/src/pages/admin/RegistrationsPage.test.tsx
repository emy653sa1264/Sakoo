import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import RegistrationsPage from './RegistrationsPage';
import { adminRoutes, calls, json, list, mockApi, renderRoutes, row } from './test-utils';

const page = (path = '/admin/registrations') => renderRoutes([{ path: '/admin/registrations', element: <RegistrationsPage /> }], path);
const lastList = (fn: ReturnType<typeof mockApi>) =>
  calls(fn)
    .filter((c) => c.url.pathname === '/api/v1/admin/registrations')
    .at(-1)!.url.searchParams;

beforeAll(() => {
  URL.createObjectURL ??= () => 'blob:x';
  URL.revokeObjectURL ??= () => {};
});
afterEach(() => vi.unstubAllGlobals());

describe('RegistrationsPage — queue', () => {
  it('shows the KPI cards from /stats', async () => {
    mockApi(...adminRoutes());
    page();
    const kpis = await screen.findByRole('region', { name: 'آمار بررسی' });
    await within(kpis).findByText('۳۸');
    expect(within(kpis).getByText('۶ مورد بیش از ۴۸ ساعت')).toBeInTheDocument();
    expect(within(kpis).getByText('۲۱')).toBeInTheDocument();
    expect(within(kpis).getByText('میانگین بررسی ۴ دقیقه')).toBeInTheDocument();
    expect(within(kpis).getByText('۱۲')).toBeInTheDocument();
    expect(within(kpis).getByText('۸ مورد مدرک ناخوانا')).toBeInTheDocument();
    expect(within(kpis).getByText('ویدیوی کلوب ۱۸۰')).toBeInTheDocument();
  });

  it('renders rows and status tabs with counts; switching tab requests that status from page 1', async () => {
    const fn = mockApi(...adminRoutes());
    page('/admin/registrations?page=2');
    expect(await screen.findByText('علی رضایی')).toBeInTheDocument();
    expect(screen.getByText('کد پیگیری ۸۴۲۱۷')).toBeInTheDocument();
    expect(screen.getByText('۵۲ ساعت')).toBeInTheDocument();
    const pending = screen.getByRole('tab', { name: /در انتظار بررسی/ });
    expect(pending).toHaveAttribute('aria-selected', 'true');
    expect(pending).toHaveTextContent('۳۸');
    expect(screen.getByRole('tab', { name: /تأییدشده/ })).toHaveTextContent('۱٬۲۰۴');
    expect(lastList(fn).get('status')).toBe('pending');

    await userEvent.click(screen.getByRole('tab', { name: /ردشده/ }));
    await waitFor(() => expect(lastList(fn).get('status')).toBe('rejected'));
    expect(lastList(fn).get('page')).toBe('1');
  });

  it('sends role, province, discipline, sort and debounced search to the API', async () => {
    const fn = mockApi(...adminRoutes());
    page();
    await screen.findByText('علی رضایی');
    await userEvent.selectOptions(screen.getByLabelText('نقش'), 'coach');
    await waitFor(() => expect(lastList(fn).get('role')).toBe('coach'));
    await waitFor(() => expect(screen.getByRole('option', { name: 'فارس' })).toBeInTheDocument());
    await userEvent.selectOptions(screen.getByLabelText('استان'), 'fars');
    await waitFor(() => expect(lastList(fn).get('provinceId')).toBe('fars'));
    await userEvent.selectOptions(screen.getByLabelText('رشته'), 'taekwondo');
    await waitFor(() => expect(lastList(fn).get('disciplineId')).toBe('taekwondo'));
    await userEvent.selectOptions(screen.getByLabelText('ترتیب'), 'newest');
    await waitFor(() => expect(lastList(fn).get('sort')).toBe('newest'));
    await userEvent.type(screen.getByRole('searchbox', { name: 'جستجوی درخواست' }), 'رضایی');
    await waitFor(() => expect(lastList(fn).get('q')).toBe('رضایی'));
  });

  it('paginates', async () => {
    const big = { ...list(), total: 45 };
    const fn = mockApi((u) => (u.pathname === '/api/v1/admin/registrations' ? json(200, big) : undefined), ...adminRoutes());
    page();
    expect(await screen.findByText('صفحهٔ ۱ از ۳')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'صفحهٔ بعد' }));
    await waitFor(() => expect(lastList(fn).get('page')).toBe('2'));
  });

  it('marks incomplete documents and shows — for roles without documents', async () => {
    mockApi(...adminRoutes({ list: list([row({ docsProvided: 1 }), row({ id: 'p', role: 'parent', docsRequired: 0, docsProvided: 0 })]) }));
    page();
    expect(await screen.findByText('۱ از ۲')).toHaveClass('text-danger');
    expect(within(screen.getByRole('region', { name: 'صف درخواست‌ها' })).getByText('—')).toBeInTheDocument();
  });

  it('shows an empty state when nothing matches', async () => {
    mockApi(...adminRoutes({ list: { items: [], total: 0, counts: { pending: 0, approved: 0, rejected: 0, correction_required: 0 } } }));
    page();
    expect(await screen.findByText('درخواستی پیدا نشد')).toBeInTheDocument();
  });

  it('opens the application when a row is clicked and keeps it in the URL', async () => {
    mockApi(...adminRoutes());
    const { router } = page();
    await userEvent.click(await screen.findByRole('button', { name: /باشگاه آرین/ }));
    expect(router.state.location.search).toContain('id=a2');
    expect(await screen.findByRole('dialog')).toBeInTheDocument();
  });

  it('moves on to the next application after a decision', async () => {
    const fn = mockApi(
      (u, i) => (i.method === 'POST' && u.pathname === '/api/v1/admin/registrations/a1/approve' ? json(200, { id: 'a1' }) : undefined),
      ...adminRoutes(),
    );
    const { router } = page('/admin/registrations?id=a1');
    const dialog = await screen.findByRole('dialog');
    await within(dialog).findByRole('heading', { name: 'علی رضایی' });
    for (const b of within(dialog).getAllByRole('button', { name: /^درست است/ })) await userEvent.click(b);
    await userEvent.click(within(dialog).getByRole('button', { name: 'تأیید' }));
    await waitFor(() => expect(router.state.location.search).toContain('id=a2'));
    expect(calls(fn, 'POST')).toHaveLength(1);
  });

  it('exports every matching row as CSV', async () => {
    const fn = mockApi(...adminRoutes());
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    page();
    await screen.findByText('علی رضایی');
    await userEvent.click(screen.getByRole('button', { name: 'خروجی اکسل' }));
    await waitFor(() => expect(click).toHaveBeenCalled());
    expect(lastList(fn).get('limit')).toBe('100');
    click.mockRestore();
  });
});
