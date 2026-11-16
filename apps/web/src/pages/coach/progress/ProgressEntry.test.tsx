import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { fakeAuth, me, mockFetch, renderPage } from '@/test/render';
import { studentRows } from '@/features/coach/fixtures';
import ProgressEntryPage from './ProgressEntryPage';

afterEach(() => vi.unstubAllGlobals());

const auth = fakeAuth({ user: me({ roles: [{ role: 'coach', status: 'approved' }] }) });
const progress = [
  {
    skillKey: 'split-180',
    skillName: 'اسپلیت ۱۸۰ درجه',
    value: 91,
    updatedAt: '2026-11-11T10:00:00.000Z',
    history: [{ value: 91, delta: 6, at: '2026-11-11T10:00:00.000Z' }],
  },
];

describe('ProgressEntryPage (board 05 «ثبت پیشرفت»)', () => {
  it('asks for a student first', async () => {
    mockFetch({ 'GET /coach/students': () => studentRows, 'GET /coach/students/st1/progress': () => progress });
    renderPage(<ProgressEntryPage />, { path: '/coach/progress', auth });
    expect(screen.queryByRole('button', { name: 'ذخیرهٔ پیشرفت' })).not.toBeInTheDocument();
    await userEvent.click(await screen.findByRole('button', { name: /سارا محمدی/ }));
    expect(await screen.findByRole('link', { name: 'تغییر' })).toHaveAttribute('href', '/coach/progress');
    expect(await screen.findByRole('meter', { name: 'اسپلیت ۱۸۰ درجه' })).toBeInTheDocument();
  });

  it('steps the value from the previous record and saves with a note', async () => {
    const fetch = mockFetch({
      'GET /coach/students': () => studentRows,
      'GET /coach/students/st1/progress': () => progress,
      'POST /coach/students/st1/progress': (b) => ({
        skill: { ...progress[0], value: (b as { value: number }).value, previous: 91, delta: 5 },
        badge: null,
      }),
    });
    renderPage(<ProgressEntryPage />, { path: '/coach/progress?student=st1&skill=split-180', auth });
    expect(await screen.findByText('سارا محمدی')).toBeInTheDocument();
    const arc = await screen.findByRole('meter', { name: 'اسپلیت ۱۸۰ درجه' });
    expect(arc).toHaveAttribute('aria-valuenow', '91');
    for (let i = 0; i < 5; i++) await userEvent.click(screen.getByRole('button', { name: 'افزایش' }));
    expect(arc).toHaveAttribute('aria-valuenow', '96');
    expect(screen.getByText('۵٪+')).toBeInTheDocument();
    await userEvent.type(screen.getByLabelText(/یادداشت مربی/), 'پای چپ کامل روی زمین');
    await userEvent.click(screen.getByRole('button', { name: 'ذخیرهٔ پیشرفت' }));
    await waitFor(() => {
      const c = fetch.mock.calls.find(([, i]) => i?.method === 'POST');
      expect(JSON.parse(String(c![1]!.body))).toEqual({ skillKey: 'split-180', value: 96, note: 'پای چپ کامل روی زمین' });
    });
  });

  it('records a custom skill', async () => {
    const fetch = mockFetch({
      'GET /coach/students': () => studentRows,
      'GET /coach/students/st1/progress': () => [],
      'POST /coach/students/st1/progress': () => ({ skill: { ...progress[0], previous: 0, delta: 10 }, badge: null }),
    });
    renderPage(<ProgressEntryPage />, { path: '/coach/progress?student=st1', auth });
    await userEvent.click(await screen.findByRole('button', { name: '+ مهارت' }));
    await userEvent.type(screen.getByLabelText('نام مهارت جدید'), 'بالانس روی دست');
    await userEvent.click(screen.getByRole('button', { name: 'افزودن مهارت' }));
    for (let i = 0; i < 10; i++) await userEvent.click(screen.getByRole('button', { name: 'افزایش' }));
    await userEvent.click(screen.getByRole('button', { name: 'ذخیرهٔ پیشرفت' }));
    await waitFor(() => {
      const c = fetch.mock.calls.find(([, i]) => i?.method === 'POST');
      const body = JSON.parse(String(c![1]!.body));
      expect(body).toMatchObject({ skillName: 'بالانس روی دست', value: 10 });
      expect(body.skillKey).toMatch(/^custom-[a-z0-9]+$/);
    });
  });
});
