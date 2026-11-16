import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { apiError, fakeAuth, me, mockFetch, renderPage } from '@/test/render';
import type { CoachFinance } from '@/features/finance/api';
import FinancePage from './FinancePage';

afterEach(() => vi.unstubAllGlobals());

const auth = fakeAuth({ user: me({ firstName: 'علی', roles: [{ role: 'coach', status: 'approved', coachCode: '4218' }] }) });

const months = ['1404-09', '1404-10', '1404-11', '1404-12', '1405-01', '1405-02', '1405-03', '1405-04', '1405-05', '1405-06', '1405-07', '1405-08'];
const NAMES = ['آذر', 'دی', 'بهمن', 'اسفند', 'فروردین', 'اردیبهشت', 'خرداد', 'تیر', 'مرداد', 'شهریور', 'مهر', 'آبان'];

function financeFixture(over: Partial<CoachFinance> = {}): CoachFinance {
  return {
    months: months.map((p, i) => ({ period: p, periodName: `${NAMES[i]} ${p.slice(0, 4)}`, toman: i === 11 ? 3_600_000 : i === 10 ? 1_800_000 : 0 })),
    summary: { period: '1405-08', periodName: 'آبان 1405', current: true, received: 3_600_000, expected: 5_400_000, outstanding: 4_500_000, overdueStudents: 2, dueDay: 10 },
    classes: [{ classId: 'c1', title: 'تکواندو نونهالان · گروه آ', feeToman: 1_800_000, enrolled: 3, paidCount: 2, unpaidCount: 1, received: 3_600_000 }],
    unpaid: [
      { classId: 'c1', classTitle: 'تکواندو نونهالان · گروه آ', studentId: 's1', studentName: 'سارا محمدی', period: '1405-07', periodName: 'مهر 1405', amount: 1_800_000, status: 'overdue', dueDate: '2026-10-01' },
      { classId: 'c1', classTitle: 'تکواندو نونهالان · گروه آ', studentId: 's2', studentName: 'امیرعلی کاظمی', period: '1405-08', periodName: 'آبان 1405', amount: 900_000, status: 'overdue', dueDate: '2026-10-31', remindedAt: new Date().toISOString() },
    ],
    recent: [{ id: 'e1', amount: 1_800_000, balanceAfter: 3_600_000, kind: 'tuition_income', description: 'دریافت شهریهٔ نیایش احمدی — تکواندو', createdAt: '2026-11-10T10:00:00Z' }],
    ...over,
  };
}

function setup(over: Partial<CoachFinance> = {}, remind: (body: unknown) => unknown = () => ({ sent: 1, skipped: 0 })) {
  return mockFetch({
    'GET /coach/finance': (_b, url) => {
      const p = url.searchParams.get('period');
      return p ? financeFixture({ summary: { ...financeFixture().summary, period: p, periodName: 'مهر 1405', current: false, received: 1_800_000 } }) : financeFixture(over);
    },
    'POST /coach/finance/reminders': (body) => remind(body),
  });
}

describe('FinancePage (/coach/finance)', () => {
  it('shows KPIs, the per-class table, unpaid fees and recent tuition', async () => {
    setup();
    renderPage(<FinancePage />, { path: '/coach/finance', auth });
    expect(await screen.findByRole('heading', { level: 1, name: 'گزارش مالی' })).toBeInTheDocument();
    const kpis = screen.getByRole('region', { name: 'خلاصهٔ مالی' });
    expect(within(kpis).getByText('۳٬۶۰۰٬۰۰۰')).toBeInTheDocument();
    expect(within(kpis).getByText('۴٬۵۰۰٬۰۰۰')).toBeInTheDocument();
    expect(within(kpis).getByText('۲')).toBeInTheDocument();
    expect(within(kpis).getByText(/۱۰۰٪/)).toBeInTheDocument(); // +100% vs مهر

    const classes = screen.getByRole('region', { name: 'شهریهٔ کلاس‌ها' });
    expect(within(classes).getAllByText('تکواندو نونهالان · گروه آ').length).toBeGreaterThan(0);

    const unpaid = screen.getByRole('region', { name: 'شهریه‌های پرداخت‌نشده' });
    expect(within(unpaid).getByText('سارا محمدی')).toBeInTheDocument();
    expect(within(unpaid).getByText(/مهر ۱۴۰۵/)).toBeInTheDocument();

    expect(screen.getByText('دریافت شهریهٔ نیایش احمدی — تکواندو')).toBeInTheDocument();
    expect(screen.getAllByRole('link', { name: /کیف پول/ })[0]).toHaveAttribute('href', '/coach/wallet');
  });

  it('switches month', async () => {
    const fetch = setup();
    renderPage(<FinancePage />, { path: '/coach/finance', auth });
    const select = await screen.findByRole('combobox', { name: 'ماه' });
    await userEvent.selectOptions(select, '1405-07');
    await waitFor(() => expect(fetch.mock.calls.some(([u]) => String(u).includes('period=1405-07'))).toBe(true));
    expect(await screen.findByText('شهریه‌های دریافتی مهر ۱۴۰۵')).toBeInTheDocument();
  });

  it('sends one reminder; a fee reminded in the last 24 h cannot be reminded again', async () => {
    const fetch = setup();
    renderPage(<FinancePage />, { path: '/coach/finance', auth });
    const unpaid = await screen.findByRole('region', { name: 'شهریه‌های پرداخت‌نشده' });
    const sara = within(unpaid).getByText('سارا محمدی').closest('li')!;
    await userEvent.click(within(sara).getByRole('button', { name: 'ارسال یادآور' }));
    await waitFor(() => {
      const call = fetch.mock.calls.find(([u, i]) => String(u).includes('/coach/finance/reminders') && i?.method === 'POST');
      expect(JSON.parse(String(call![1]!.body))).toEqual({ classId: 'c1', studentId: 's1', period: '1405-07' });
    });
    const amir = within(unpaid).getByText('امیرعلی کاظمی').closest('li')!;
    expect(within(amir).getByRole('button', { name: /یادآور ارسال شد/ })).toBeDisabled();
  });

  it('sends reminders to all overdue fees and reports the result', async () => {
    const fetch = setup({}, () => ({ sent: 1, skipped: 1 }));
    renderPage(<FinancePage />, { path: '/coach/finance', auth });
    await userEvent.click(await screen.findByRole('button', { name: 'ارسال یادآور پرداخت به همه' }));
    await waitFor(() => {
      const call = fetch.mock.calls.find(([u, i]) => String(u).includes('/coach/finance/reminders') && i?.method === 'POST');
      expect(JSON.parse(String(call![1]!.body))).toEqual({ all: true });
    });
    expect(await screen.findByRole('status')).toHaveTextContent('یادآور پرداخت برای ۱ مورد ارسال شد.');
  });

  it('shows an API error for a reminder', async () => {
    setup({}, () => apiError(409, 'REMINDER_TOO_SOON', 'برای این شهریه در ۲۴ ساعت گذشته یادآور فرستاده شده است.'));
    renderPage(<FinancePage />, { path: '/coach/finance', auth });
    const unpaid = await screen.findByRole('region', { name: 'شهریه‌های پرداخت‌نشده' });
    await userEvent.click(within(within(unpaid).getByText('سارا محمدی').closest('li')!).getByRole('button', { name: 'ارسال یادآور' }));
    expect(await screen.findByRole('status')).toHaveTextContent('۲۴ ساعت گذشته');
  });

  it('shows the first six unpaid fees and expands to all', async () => {
    const row = financeFixture().unpaid[0];
    const many = Array.from({ length: 8 }, (_, i) => ({ ...row, studentId: `x${i}`, studentName: `هنرجو ${i}` }));
    setup({ unpaid: many });
    renderPage(<FinancePage />, { path: '/coach/finance', auth });
    const unpaid = await screen.findByRole('region', { name: 'شهریه‌های پرداخت‌نشده' });
    expect(within(unpaid).getAllByRole('listitem')).toHaveLength(6);
    expect(within(unpaid).getByText('۸ شهریهٔ معوق از ۸ هنرجو')).toBeInTheDocument();
    await userEvent.click(within(unpaid).getByRole('button', { name: 'نمایش همه (۸ مورد)' }));
    expect(within(unpaid).getAllByRole('listitem')).toHaveLength(8);
  });

  it('shows empty states for a coach without classes', async () => {
    setup({ classes: [], unpaid: [], recent: [], summary: { ...financeFixture().summary, received: 0, outstanding: 0, overdueStudents: 0, expected: 0 } });
    renderPage(<FinancePage />, { path: '/coach/finance', auth });
    expect(await screen.findByText('همهٔ شهریه‌ها پرداخت شده است')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'ارسال یادآور پرداخت به همه' })).not.toBeInTheDocument();
    expect(screen.getByText('هنوز کلاس فعالی ندارید')).toBeInTheDocument();
  });
});
