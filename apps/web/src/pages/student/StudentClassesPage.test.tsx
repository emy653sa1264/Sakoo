import { screen, within } from '@testing-library/react';
import { mockFetch, renderPage } from '@/test/render';
import StudentClassesPage from './StudentClassesPage';

afterEach(() => vi.unstubAllGlobals());

const cls = (over: object = {}) => ({
  id: 'k1',
  title: 'تکواندو نونهالان آ',
  disciplineName: 'تکواندو',
  level: 'نونهالان',
  location: 'سالن ۲',
  schedule: [
    { weekday: 0, start: '16:00', end: '17:30' },
    { weekday: 2, start: '16:00', end: '17:30' },
  ],
  feeToman: 1_800_000,
  coachId: 'c1',
  coachName: 'علی رضایی',
  nextSession: { classId: 'k1', classTitle: 'تکواندو نونهالان آ', date: '2099-01-03', start: '16:00', end: '17:30', startsAt: '2099-01-03T12:30:00.000Z' },
  ...over,
});
const fee = (over: object = {}) => ({
  classId: 'k1', classTitle: 'تکواندو نونهالان آ', coachId: 'c1', coachName: 'علی رضایی', studentId: 's1',
  period: '1405-09', periodName: 'آذر 1405', current: true, amount: 1_800_000, status: 'paid', ...over,
});

describe('StudentClassesPage', () => {
  it('shows each class with coach, schedule, next session and this month’s fee status', async () => {
    mockFetch({
      'GET /student/classes': () => [cls(), cls({ id: 'k2', title: 'آمادگی جسمانی', nextSession: null, location: undefined })],
      'GET /tuition': () => [fee(), fee({ classId: 'k2', status: 'unpaid' })],
    });
    renderPage(<StudentClassesPage />, { path: '/student/classes' });
    const first = await screen.findByRole('article', { name: 'تکواندو نونهالان آ' });
    expect(first).toHaveTextContent('تکواندو · نونهالان');
    expect(first).toHaveTextContent('علی رضایی');
    expect(first).toHaveTextContent('شنبه، دوشنبه · ۱۶:۰۰ تا ۱۷:۳۰');
    expect(first).toHaveTextContent('سالن ۲');
    expect(first).toHaveTextContent('جلسهٔ بعد');
    expect(first).toHaveTextContent('۱٬۸۰۰٬۰۰۰ تومان');
    expect(await within(first).findByText('شهریهٔ آذر پرداخت شد')).toBeInTheDocument();

    const second = screen.getByRole('article', { name: 'آمادگی جسمانی' });
    expect(await within(second).findByText('شهریهٔ آذر پرداخت نشده')).toBeInTheDocument();
    expect(within(second).getByRole('link', { name: 'پرداخت' })).toHaveAttribute('href', '/student/payments');
    expect(second).toHaveTextContent('جلسهٔ پیش‌رو در هفتهٔ آینده نیست');
  });

  it('shows an empty state without classes', async () => {
    mockFetch({ 'GET /student/classes': () => [], 'GET /tuition': () => [] });
    renderPage(<StudentClassesPage />, { path: '/student/classes' });
    expect(await screen.findByText('هنوز در کلاسی ثبت نشده‌اید')).toBeInTheDocument();
  });
});
