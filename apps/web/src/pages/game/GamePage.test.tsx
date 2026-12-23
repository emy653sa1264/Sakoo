import { DEFAULT_GAME_MISSIONS, levelOf, type GameDto } from '@seko/shared';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { fakeAuth, me, mockFetch, renderPage } from '@/test/render';
import GamePage from './GamePage';

const dto = (over: Partial<GameDto> = {}): GameDto => ({
  points: 150, weekPoints: 40, level: levelOf(150), streak: 3, todaySteps: 0, canLogWeight: false, weights: [], children: [],
  missions: DEFAULT_GAME_MISSIONS.filter((m) => m.metric !== 'weight').map(({ key, ...m }) => ({ ...m, id: key, active: true, have: 0, done: false })), ...over,
});
const render = (d: GameDto, log = vi.fn(() => d)) => {
  vi.stubGlobal('fetch', mockFetch({
    'GET /game/me': () => d,
    'POST /game/log': log,
    'GET /game/leaderboard': (_b, url) => ({ rows: url.searchParams.get('scope') === 'teams' ? [{ name: 'تیم علی رضایی', points: 17, me: true }] : [{ name: 'سارا م', points: 90, me: false }], myRank: 25 }),
  }));
  renderPage(<GamePage />, { path: '/game', auth: fakeAuth({ user: me() }) });
  return log;
};

describe('GamePage', () => {
  it('logs steps typed with Persian digits and refuses an impossible number', async () => {
    const log = render(dto());
    const input = await screen.findByLabelText(/پیاده‌روی امروز/, { selector: 'input' });
    fireEvent.change(input, { target: { value: '۹۰۰۰۰' } });
    fireEvent.click(screen.getByRole('button', { name: 'ثبت پیاده‌روی امروز' }));
    expect(log).not.toHaveBeenCalled();
    fireEvent.change(input, { target: { value: '۷۵۰۰' } });
    fireEvent.click(screen.getByRole('button', { name: 'ثبت پیاده‌روی امروز' }));
    await waitFor(() => expect(log).toHaveBeenCalledWith(expect.objectContaining({ kind: 'steps', value: 7500 }), expect.anything()));
  });

  it('shows the weight form to adults only and a family action per child', async () => {
    render(dto());
    await screen.findByText('امروز چه کردید؟');
    expect(screen.queryByText('وزن این هفته')).toBeNull();
  });

  it('a parent logs a family activity once a day', async () => {
    render(dto({ canLogWeight: true, children: [{ id: 'c1', name: 'سارا', doneToday: true }] }));
    expect(await screen.findByText('وزن این هفته')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'امروز ثبت شد' })).toHaveProperty('disabled', true);
  });

  it('switches between the individual and team boards and shows a rank outside the list', async () => {
    render(dto());
    expect(await screen.findByText('۱. سارا م')).toBeTruthy();
    expect(screen.getByText('رتبهٔ شما: ۲۵')).toBeTruthy();
    fireEvent.click(within(screen.getByRole('group', { name: 'نوع رقابت' })).getByRole('button', { name: 'گروهی' }));
    expect(await screen.findByText('۱. تیم علی رضایی (تیم شما)')).toBeTruthy();
  });
});
