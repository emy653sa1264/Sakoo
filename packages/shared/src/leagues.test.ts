import { describe, expect, it } from 'vitest';
import { LeagueInput, defaultLeagueStages, leagueProgress } from './leagues';

describe('leagues', () => {
  it('opens stages in order and never counts an activity twice', () => {
    const stages = defaultLeagueStages();
    expect(LeagueInput.safeParse({ title: 'لیگ', stages }).success).toBe(true);
    const none = leagueProgress(stages, { attendance: 0, checkin: 9, lesson: 9 }, []);
    expect([none[0]!.done, none[1]!.locked]).toEqual([false, true]);
    const p = leagueProgress(stages, { attendance: 1, checkin: 9, lesson: 9 }, ['1:1']);
    expect(p.slice(0, 3).map((s) => s.done)).toEqual([true, true, false]);
    expect(p[2]!.missions[0]).toEqual({ done: false, have: 0 });
  });
});
