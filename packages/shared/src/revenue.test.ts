import { describe, expect, it } from 'vitest';
import { DEFAULT_REVENUE_SETTINGS, splitRevenue, type RevenueRules, type RuledService } from './revenue';
import { levelOf } from './game';

const ten = { enabled: true, mode: 'percent' as const, value: 10 };
const rules: RevenueRules = { revenue: DEFAULT_REVENUE_SETTINGS, coachShare: { shop_order: ten, club_fee: ten } };

describe('revenue engine', () => {
  it.each<[RuledService, number, number, number]>([
    ['club', 10, 30, 60],
    ['store', 10, 0, 90],
    ['challenge', 0, 0, 100],
    ['league', 0, 0, 100],
    ['competition', 15, 0, 85],
    ['parents', 85, 0, 15],
    ['platformCourse', 5, 0, 95],
    ['coachCourse', 85, 0, 15],
    ['tuition', 100, 0, 0],
  ])('%s is split by the default table', (service, coach, judges, platform) => {
    expect(splitRevenue(service, 100_000, rules)).toEqual({ gross: 100_000, coach: coach * 1000, judges: judges * 1000, platform: platform * 1000 });
  });

  it('parts always add up, also with odd amounts and rules that ask for too much', () => {
    const greedy: RevenueRules = { ...rules, coachShare: { ...rules.coachShare, club_fee: { enabled: true, mode: 'fixed', value: 5000 } } };
    for (const gross of [0, 1, 7, 999]) {
      const s = splitRevenue('club', gross, greedy);
      expect(s.coach + s.judges + s.platform).toBe(gross);
      expect(s.platform).toBeGreaterThanOrEqual(0);
    }
  });
});

it('levels start at 0, 100, 300, 600 points', () => {
  expect([0, 99, 100, 299, 300, 600].map((p) => levelOf(p).level)).toEqual([1, 1, 2, 2, 3, 4]);
  expect(levelOf(150)).toMatchObject({ from: 100, next: 300 });
});
