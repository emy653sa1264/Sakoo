import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { fakeAuth, me, mockFetch, renderPage } from '@/test/render';
import { sessionFixture, TODAY } from '@/features/coach/fixtures';
import AttendancePage from './AttendancePage';
import SessionAttendancePage from './SessionAttendancePage';

afterEach(() => vi.unstubAllGlobals());

const auth = fakeAuth({ user: me({ roles: [{ role: 'coach', status: 'approved' }] }) });

describe('AttendancePage', () => {
  it('lists the day’s classes and opens a session', async () => {
    mockFetch({
      'GET /coach/sessions': () => ({
        date: TODAY,
        items: [
          { classId: 'c0', classTitle: 'ووشو بزرگسالان', start: '10:00', end: '11:30', studentCount: 16, sessionId: 's0', recorded: true, counts: { present: 14, late: 0, absent: 2 } },
          { classId: 'c1', classTitle: 'تکواندو نونهالان آ', start: '16:00', end: '17:30', studentCount: 20, sessionId: null, recorded: false, counts: null },
        ],
      }),
      'POST /coach/classes/c1/sessions': () => sessionFixture({ id: 's1' }),
    });
    renderPage(<AttendancePage />, { path: '/coach/attendance', auth });
    expect(await screen.findByText('۱۴ حاضر · ۲ غایب')).toBeInTheDocument();
    const row = screen.getByRole('listitem', { name: /تکواندو نونهالان آ/ });
    await userEvent.click(within(row).getByRole('button', { name: 'ثبت حضور' }));
    await waitFor(() => expect(screen.getByTestId('where')).toHaveTextContent('/coach/attendance/s1'));
  });
});

describe('SessionAttendancePage (board 05)', () => {
  it('defaults everyone to present, marks absent/late in one tap and saves all', async () => {
    const fetch = mockFetch({
      'GET /coach/sessions/s1': () => sessionFixture(),
      'PUT /coach/sessions/s1/attendance': (body) => {
        const b = body as { records: { studentId: string; status: 'present' | 'late' | 'absent' }[] };
        return sessionFixture({
          recorded: true,
          students: sessionFixture().students.map((s) => ({ ...s, status: b.records.find((r) => r.studentId === s.id)!.status })),
        });
      },
    });
    renderPage(<SessionAttendancePage />, { path: '/coach/attendance/s1', pattern: '/coach/attendance/:sessionId', auth });
    expect(await screen.findByRole('heading', { level: 1, name: 'تکواندو نونهالان آ' })).toBeInTheDocument();
    const counts = screen.getByRole('group', { name: 'خلاصهٔ حضور' });
    expect(within(counts).getByText('۳')).toBeInTheDocument();

    expect(screen.getByText('۳ غیبت متوالی')).toBeInTheDocument();
    const mohammad = screen.getByRole('radiogroup', { name: 'محمد صادقی' });
    await userEvent.click(within(mohammad).getByRole('radio', { name: 'غایب' }));
    const amir = screen.getByRole('radiogroup', { name: 'امیرعلی کاظمی' });
    await userEvent.click(within(amir).getByRole('radio', { name: 'تأخیر' }));
    expect(within(amir).getByRole('radio', { name: 'تأخیر' })).toHaveAttribute('aria-checked', 'true');
    expect(within(counts).getAllByText('۱')).toHaveLength(3);

    await userEvent.click(screen.getByRole('button', { name: 'ثبت حضور و غیاب · ۳ نفر' }));
    await waitFor(() => expect(screen.getByText('حضور و غیاب ثبت شد')).toBeInTheDocument());
    const put = fetch.mock.calls.find(([, i]) => i?.method === 'PUT')!;
    expect(JSON.parse(String(put[1]!.body))).toEqual({
      records: [
        { studentId: 'st1', status: 'present' },
        { studentId: 'st2', status: 'late' },
        { studentId: 'st3', status: 'absent' },
      ],
    });
  });

  it('keeps already-recorded marks and «همه حاضر» resets them', async () => {
    mockFetch({
      'GET /coach/sessions/s1': () =>
        sessionFixture({ recorded: true, students: sessionFixture().students.map((s) => ({ ...s, status: 'absent' as const })) }),
    });
    renderPage(<SessionAttendancePage />, { path: '/coach/attendance/s1', pattern: '/coach/attendance/:sessionId', auth });
    const sara = await screen.findByRole('radiogroup', { name: 'سارا محمدی' });
    expect(within(sara).getByRole('radio', { name: 'غایب' })).toHaveAttribute('aria-checked', 'true');
    await userEvent.click(screen.getByRole('button', { name: 'همه حاضر' }));
    expect(within(sara).getByRole('radio', { name: 'حاضر' })).toHaveAttribute('aria-checked', 'true');
  });
});
