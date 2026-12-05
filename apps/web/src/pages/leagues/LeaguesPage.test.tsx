import { defaultLeagueStages, leagueProgress } from '@seko/shared';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { describe, expect, it, vi } from 'vitest';
import LeaguesPage from './LeaguesPage';

const stages = defaultLeagueStages();
const progress = leagueProgress(stages, { attendance: 1, checkin: 0, lesson: 0 }, []);
vi.mock('@/features/leagues/api', () => ({
  leagueKeys: { mine: ['leagues'] },
  joinLeague: vi.fn(),
  fetchLeagues: async () => ({ items: [{ id: 'l', title: 'لیگ', startsAt: '2026-12-01', endsAt: '2026-12-31', active: true, ended: false, players: 1, stages, ranking: [], me: { points: 100, stagesDone: 1, rank: 1, progress } }] }),
}));

describe('LeaguesPage', () => {
  it('opens on the current stage with its next action, and shows any other stage from the path', async () => {
    render(<QueryClientProvider client={new QueryClient()}><MemoryRouter><LeaguesPage /></MemoryRouter></QueryClientProvider>);
    const card = await screen.findByRole('region', { name: 'مرحلهٔ انتخاب‌شده' });
    expect(within(card).getByRole('heading').textContent).toBe(stages[1]!.title);
    expect(within(card).getByRole('link', { name: 'ثبت تمرین' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: `${stages[2]!.title}، قفل` }));
    expect(within(card).getByRole('heading').textContent).toBe(stages[2]!.title);
    expect(within(card).queryByRole('link')).toBeNull();
  });
});
