import { screen, within } from '@testing-library/react';
import { badges, coachInfo, skills, studentDashboard } from '@/features/family/fixtures';
import { mockFetch, renderPage } from '@/test/render';
import StudentDashboardPage from './StudentDashboardPage';

afterEach(() => vi.unstubAllGlobals());

const routes = (dash = studentDashboard()) => ({
  'GET /student/dashboard': () => dash,
  'GET /student/progress': () => skills,
  'GET /student/badges': () => badges,
  'GET /student/coach': () => coachInfo,
});

describe('StudentDashboardPage', () => {
  it('shows goal, next class, attendance, this week, skills, badges and coach', async () => {
    mockFetch(routes());
    renderPage(<StudentDashboardPage />, { path: '/student' });

    expect(await screen.findByRole('heading', { level: 1, name: 'سارا محمدی' })).toBeInTheDocument();
    const goal = screen.getByRole('region', { name: 'نزدیک‌ترین هدف' });
    expect(within(goal).getByText('اسپلیت ۱۸۰ درجه')).toBeInTheDocument();
    expect(within(goal).getByRole('meter')).toHaveAttribute('aria-valuenow', '96');
    expect(within(goal).getByText(/فقط ۴٪ تا نشان طلایی/)).toBeInTheDocument();

    const next = screen.getByRole('region', { name: 'کلاس بعدی' });
    expect(within(next).getByText(/۱۶:۰۰/)).toBeInTheDocument();
    expect(within(next).getByText(/سالن ۲/)).toBeInTheDocument();

    const att = screen.getByRole('region', { name: 'حضور این ماه' });
    expect(within(att).getByText('۹۲٪')).toBeInTheDocument();
    expect(within(att).getByText('۱۱ از ۱۲ جلسه')).toBeInTheDocument();

    const training = screen.getByRole('region', { name: 'تمرین این هفته' });
    expect(within(training).getByText('کشش پروانه')).toBeInTheDocument();
    expect(within(training).getByText(/هفتهٔ ۵ از ۱۲/)).toBeInTheDocument();

    const sk = await screen.findByRole('region', { name: 'مهارت‌های من' });
    expect(await within(sk).findAllByRole('meter')).toHaveLength(2);

    const b = screen.getByRole('region', { name: 'آخرین نشان‌ها' });
    expect(await within(b).findByText('۵۰ جلسه حضور')).toBeInTheDocument();

    const coach = screen.getByRole('region', { name: 'مربی من' });
    expect(await within(coach).findByText('علی رضایی')).toBeInTheDocument();
    expect(within(coach).getByText(/کد ۴۲۱۸/)).toBeInTheDocument();
  });

  it('guides a student without coach data, program or goals', async () => {
    mockFetch({
      ...routes(studentDashboard({ coach: null, nearestGoal: null, nextSession: null, todayTraining: null })),
      'GET /student/progress': () => [],
      'GET /student/badges': () => ({ earned: [], locked: [], certificates: [] }),
      'GET /student/coach': () => null,
    });
    renderPage(<StudentDashboardPage />, { path: '/student' });
    expect(await screen.findByText('هنوز برنامهٔ تمرینی برای شما ثبت نشده است.')).toBeInTheDocument();
    expect(screen.getByText('کلاس پیش‌رو ندارید')).toBeInTheDocument();
    expect(screen.getByText(/مربی هنوز مهارتی ثبت نکرده/)).toBeInTheDocument();
  });
});
