import { fireEvent, screen, waitFor } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { fakeAuth, me, mockFetch, renderPage } from '@/test/render';
import ParentServicesPage from './ParentServicesPage';

it('lists only the services for parents and lets the parent confirm a league mission', async () => {
  const approve = vi.fn(() => ({ items: [] }));
  const course = { type: 'coach', teacherName: 'علی', lessonCount: 2, lessons: [], price: 0, status: 'published', enrolled: false };
  vi.stubGlobal('fetch', mockFetch({
    'GET /courses': () => ({ items: [{ ...course, id: 'a', title: 'تغذیهٔ کودک', audience: 'parents' }, { ...course, id: 'b', title: 'روپایی', audience: 'all' }] }),
    'GET /parent/leagues': () => ({ items: [{ entryId: 'e', stage: 5, mission: 1, studentName: 'سارا', leagueTitle: 'لیگ', stageTitle: 'ششم', missionTitle: 'همراهی والدین' }] }),
    'POST /parent/leagues/approve': approve,
  }));
  renderPage(<ParentServicesPage />, { path: '/parent/services', auth: fakeAuth({ user: me() }) });
  expect(await screen.findByText('تغذیهٔ کودک')).toBeTruthy();
  expect(screen.queryByText('روپایی')).toBeNull();
  fireEvent.click(await screen.findByRole('button', { name: 'تأیید همراهی والدین برای سارا' }));
  await waitFor(() => expect(approve).toHaveBeenCalledWith(expect.objectContaining({ entryId: 'e', stage: 5, mission: 1 }), expect.anything()));
});
