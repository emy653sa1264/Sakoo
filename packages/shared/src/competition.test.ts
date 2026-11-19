import { describe, expect, it } from 'vitest';
import {
  CompetitionInput,
  ageOn,
  assignWeightClass,
  categorize,
  computeStandings,
  eliminationPlacements,
  generateBracket,
  generateRoundRobin,
  generateSingleElimination,
  nextPowerOfTwo,
  seedOrder,
  validateWeightClasses,
  DEFAULT_AGE_GROUPS,
  type BracketEntry,
  type PlannedMatch,
  type WeightClass,
} from './index';

const entries = (n: number, club?: (i: number) => string | undefined): BracketEntry[] => Array.from({ length: n }, (_, i) => ({ id: `a${i + 1}`, club: club?.(i) }));

describe('age and weight', () => {
  it('computes whole years on the competition day', () => {
    expect(ageOn('2009-06-10', '2026-06-09')).toBe(16);
    expect(ageOn('2009-06-10', '2026-06-10')).toBe(17);
    expect(ageOn('2030-01-01', '2026-06-10')).toBeNaN();
    expect(ageOn('2009-13-40', '2026-06-10')).toBeNaN();
  });

  const fixed: WeightClass[] = [
    { key: 'u49', name: 'زیر ۴۹', gender: 'female', ageGroup: 'cadets', maxWeight: 49 },
    { key: 'u55', name: 'زیر ۵۵', gender: 'female', ageGroup: 'cadets', maxWeight: 55 },
    { key: 'u61', name: 'زیر ۶۱', gender: 'female', ageGroup: 'cadets', maxWeight: 61 },
    { key: 'open', name: 'وزن آزاد', gender: 'female', ageGroup: 'cadets' },
  ];
  const at = (classes: WeightClass[], model: 'fixed' | 'range' | 'dynamic' | 'open', weight: number) => assignWeightClass(classes, model, { gender: 'female', ageGroup: 'cadets', weight })?.key;

  it('fixed classes: ceiling inclusive, floor is the previous ceiling, open class takes the rest', () => {
    expect(at(fixed, 'fixed', 48.9)).toBe('u49');
    expect(at(fixed, 'fixed', 49)).toBe('u49');
    expect(at(fixed, 'fixed', 49.01)).toBe('u55');
    expect(at(fixed, 'fixed', 58.5)).toBe('u61');
    expect(at(fixed, 'fixed', 61.01)).toBe('open');
    expect(at(fixed.slice(0, 3), 'fixed', 61.01)).toBeUndefined(); // never the "nearest" class
  });

  it('range, dynamic and open models use explicit bounds', () => {
    const ranges: WeightClass[] = [
      { key: 'r1', name: 'الف', gender: 'any', ageGroup: 'any', minWeight: 40, maxWeight: 50 },
      { key: 'r2', name: 'ب', gender: 'any', ageGroup: 'any', minWeight: 50.01, maxWeight: 60 },
      { key: 'r3', name: 'آزاد', gender: 'any', ageGroup: 'any', minWeight: 60.01 },
    ];
    for (const model of ['range', 'dynamic', 'open'] as const) {
      expect(at(ranges, model, 39.9)).toBeUndefined();
      expect(at(ranges, model, 50)).toBe('r1');
      expect(at(ranges, model, 55)).toBe('r2');
      expect(at(ranges, model, 120)).toBe('r3');
    }
  });

  it('validates overlap, bounds and unknown age groups', () => {
    expect(validateWeightClasses(fixed, 'fixed', ['cadets'])).toEqual([]);
    expect(validateWeightClasses([...fixed, { key: 'x', name: 'تکراری ۵۵', gender: 'female', ageGroup: 'cadets', maxWeight: 55 }], 'fixed')).not.toEqual([]);
    expect(
      validateWeightClasses(
        [
          { key: 'a', name: 'الف', gender: 'any', ageGroup: 'any', minWeight: 40, maxWeight: 55 },
          { key: 'b', name: 'ب', gender: 'male', ageGroup: 'any', minWeight: 50, maxWeight: 60 },
        ],
        'range',
      ),
    ).toHaveLength(1);
    // different genders may share a range
    expect(
      validateWeightClasses(
        [
          { key: 'a', name: 'الف', gender: 'female', ageGroup: 'any', minWeight: 40, maxWeight: 55 },
          { key: 'b', name: 'ب', gender: 'male', ageGroup: 'any', minWeight: 40, maxWeight: 55 },
        ],
        'range',
      ),
    ).toEqual([]);
    expect(validateWeightClasses([{ key: 'a', name: 'الف', gender: 'any', ageGroup: 'nope', maxWeight: 55 }], 'fixed', ['cadets'])).toHaveLength(1);
    expect(validateWeightClasses([{ key: 'a', name: 'الف', gender: 'any', ageGroup: 'any', minWeight: 60, maxWeight: 55 }], 'range')).toHaveLength(1);
  });

  it('categorizes the design example (16 y, girl, 58.5 kg -> cadets, u61)', () => {
    const cfg = { ageGroups: DEFAULT_AGE_GROUPS, weightClasses: fixed, weightModel: 'fixed' as const, genders: ['male' as const, 'female' as const], splitBySkill: false, onDate: '2026-12-19' };
    const ok = categorize({ birthDate: '2010-03-01', gender: 'female', weight: 58.5 }, cfg);
    expect(ok.ok && ok.category.key).toBe('cadets|female|u61|-');
    expect(ok.ok && ok.category.label).toBe('نوجوانان · بانوان · زیر ۶۱');
    expect(categorize({ birthDate: '2010-03-01', gender: 'male', weight: 58.5 }, { ...cfg, genders: ['female'] })).toMatchObject({ ok: false, code: 'GENDER_INELIGIBLE' });
    expect(categorize({ birthDate: '2024-03-01', gender: 'female', weight: 20 }, cfg)).toMatchObject({ ok: false, code: 'AGE_INELIGIBLE' });
    expect(categorize({ birthDate: '2010-03-01', gender: 'female', weight: 58.5 }, { ...cfg, weightClasses: fixed.slice(0, 2) })).toMatchObject({ ok: false, code: 'WEIGHT_INELIGIBLE' });
    expect(categorize({ birthDate: '2010-03-01', gender: 'female' }, cfg)).toMatchObject({ ok: false, code: 'WEIGHT_REQUIRED' });
    // a scope with no weight classes (e.g. men here) needs no weight
    expect(categorize({ birthDate: '2010-03-01', gender: 'male' }, cfg)).toMatchObject({ ok: true });
    const skill = categorize({ birthDate: '2010-03-01', gender: 'female', weight: 40, skillLevel: 'advanced' }, { ...cfg, splitBySkill: true });
    expect(skill.ok && skill.category.skillLevel).toBe('advanced');
  });
});

describe('competition input', () => {
  const body = {
    title: 'جام تکواندو فارس',
    sportId: 'taekwondo',
    provinceId: 'fars',
    cityId: 'fars-shiraz',
    venue: 'سالن شهید دستغیب',
    eventDate: '2026-12-19',
    registrationDeadline: '2026-12-06T20:29:00Z',
    capacity: 300,
    fee: 450000,
  };
  it('applies defaults and rejects a deadline on/after the event day or overlapping classes', () => {
    const r = CompetitionInput.safeParse(body);
    expect(r.success && r.data.rules.format).toBe('auto');
    expect(r.success && r.data.ageGroups).toHaveLength(4);
    expect(CompetitionInput.safeParse({ ...body, registrationDeadline: '2026-12-19T10:00:00Z' }).success).toBe(false);
    expect(
      CompetitionInput.safeParse({ ...body, weightClasses: [{ key: 'a', name: 'الف', gender: 'any', ageGroup: 'any', maxWeight: 50 }, { key: 'b', name: 'ب', gender: 'any', ageGroup: 'any', maxWeight: 50 }] }).success,
    ).toBe(false);
    expect(CompetitionInput.safeParse({ ...body, extra: 1 }).success).toBe(false);
    expect(CompetitionInput.safeParse({ ...body, ageGroups: [{ key: 'a', name: 'الف', minAge: 10, maxAge: 15 }, { key: 'b', name: 'ب', minAge: 15 }] }).success).toBe(false);
  });
});

describe('single elimination', () => {
  it('seed order pairs strong with weak', () => {
    expect(seedOrder(8)).toEqual([1, 8, 4, 5, 2, 7, 3, 6]);
    expect(nextPowerOfTwo(13)).toBe(16);
    expect(nextPowerOfTwo(1)).toBe(1);
  });

  it.each([
    [2, 2, 0, 1],
    [3, 4, 1, 3],
    [5, 8, 3, 7],
    [8, 8, 0, 7],
    [13, 16, 3, 15],
  ])('%i athletes -> size %i, %i byes, %i matches', (n, size, byes, total) => {
    const plan = generateSingleElimination(entries(n));
    expect(plan.size).toBe(size);
    expect(plan.byes).toBe(byes);
    expect(plan.matches).toHaveLength(total);
    expect(plan.rounds).toBe(Math.log2(size));
    expect(plan.matches.filter((m) => m.bye)).toHaveLength(byes);
    // every athlete appears exactly once in round 1 or is placed in round 2 by a bye
    const placed = new Set<string>();
    for (const m of plan.matches.filter((x) => x.round === 1)) for (const id of [m.one, m.two]) if (id) placed.add(id);
    expect(placed.size).toBe(n);
    // byes go to the top seeds and never pair two empties
    for (const m of plan.matches.filter((x) => x.bye)) expect(!!m.one !== !!m.two).toBe(true);
  });

  it('13 athletes: three byes for seeds 1-3 and they are already in round 2', () => {
    const plan = generateSingleElimination(entries(13));
    const byeWinners = plan.matches.filter((m) => m.bye).map((m) => m.winner).sort();
    expect(byeWinners).toEqual(['a1', 'a2', 'a3']);
    const r2 = plan.matches.filter((m) => m.round === 2);
    for (const w of byeWinners) expect(r2.some((m) => m.one === w || m.two === w)).toBe(true);
  });

  it('feeds every non-final match into exactly one slot of the next round', () => {
    const plan = generateSingleElimination(entries(13));
    const seen = new Set<string>();
    for (const m of plan.matches) {
      if (m.round === plan.rounds) {
        expect(m.next).toBeUndefined();
        continue;
      }
      const k = `${m.next!.round}:${m.next!.number}:${m.next!.slot}`;
      expect(seen.has(k)).toBe(false);
      seen.add(k);
    }
  });

  it('1 or 0 athletes: no matches; 2 athletes: one final', () => {
    expect(generateSingleElimination(entries(1)).matches).toEqual([]);
    expect(generateSingleElimination(entries(0)).matches).toEqual([]);
    expect(generateSingleElimination(entries(2)).matches).toHaveLength(1);
  });

  it('is deterministic and reproducible with a draw seed', () => {
    const a = generateSingleElimination(entries(13), { shuffleSeed: 'c1:1' });
    const b = generateSingleElimination(entries(13), { shuffleSeed: 'c1:1' });
    const c = generateSingleElimination(entries(13), { shuffleSeed: 'c1:2' });
    expect(a).toEqual(b);
    expect(a).not.toEqual(c);
  });

  it('keeps clubmates apart in round 1 when possible', () => {
    // standard order pairs (1,8)(4,5)(2,7)(3,6): this club layout would put clubmates together without separation
    const es = entries(8, (i) => ['A', 'B', 'B', 'A', 'A', 'C', 'C', 'D'][i]);
    const plan = generateSingleElimination(es);
    const club = new Map(es.map((e) => [e.id, e.club]));
    for (const m of plan.matches.filter((x) => x.round === 1)) expect(club.get(m.one!)).not.toBe(club.get(m.two!));
  });

  it('honours explicit seeds', () => {
    const es: BracketEntry[] = [{ id: 'weak' }, { id: 'top', seed: 1 }, { id: 'second', seed: 2 }, { id: 'mid' }];
    const plan = generateSingleElimination(es);
    const final = plan.matches.find((m) => m.round === 2)!;
    expect(final.one).toBeUndefined();
    const r1 = plan.matches.filter((m) => m.round === 1);
    expect(r1[0].one).toBe('top');
    expect(r1[1].one).toBe('second');
  });
});

describe('round robin', () => {
  const pairs = (ms: PlannedMatch[]) => ms.map((m) => [m.one, m.two].sort().join('-'));
  it.each([2, 3, 4, 5, 6, 7])('%i athletes: every pair exactly once, nobody twice in a round', (n) => {
    const plan = generateRoundRobin(entries(n));
    expect(plan.matches).toHaveLength((n * (n - 1)) / 2);
    expect(new Set(pairs(plan.matches)).size).toBe(plan.matches.length);
    for (let r = 1; r <= plan.rounds; r++) {
      const ids = plan.matches.filter((m) => m.round === r).flatMap((m) => [m.one, m.two]);
      expect(new Set(ids).size).toBe(ids.length);
    }
    expect(plan.rounds).toBe(n % 2 ? n : n - 1);
  });

  it('auto picks round robin for small groups and elimination for larger ones', () => {
    expect(generateBracket(entries(5)).format).toBe('round_robin');
    expect(generateBracket(entries(5)).matches).toHaveLength(10);
    expect(generateBracket(entries(6)).format).toBe('single_elimination');
    expect(generateBracket(entries(6), { roundRobinMax: 6 }).format).toBe('round_robin');
    expect(generateBracket(entries(3), { format: 'single_elimination' }).format).toBe('single_elimination');
    expect(generateBracket(entries(8), { format: 'round_robin' }).format).toBe('round_robin');
  });
});

describe('standings', () => {
  const r = (one: string, two: string, s1: number, s2: number, winner: string | null, t1 = 0, t2 = 0) => ({ one, two, scoreOne: s1, scoreTwo: s2, winner, technicalOne: t1, technicalTwo: t2 });
  const results = [r('a', 'b', 1, 0, 'a'), r('a', 'c', 0, 1, 'c'), r('a', 'd', 0, 1, 'd'), r('b', 'c', 9, 0, 'b'), r('b', 'd', 0, 1, 'd'), r('c', 'd', 1, 0, 'c')];

  it('head to head before point difference when configured that way', () => {
    // a and b both have 3 points; a beat b, but b has the better difference
    const s = computeStandings(['a', 'b', 'c', 'd'], results, { tieBreakers: ['points', 'head_to_head', 'point_difference'] });
    expect(s.map((x) => x.id)).toEqual(['c', 'd', 'a', 'b']);
    expect(s.map((x) => x.rank)).toEqual([1, 2, 3, 4]);
  });

  it('applies the exact configured order: difference first reverses the tied pairs', () => {
    const s = computeStandings(['a', 'b', 'c', 'd'], results, { tieBreakers: ['points', 'point_difference', 'head_to_head'] });
    expect(s.map((x) => x.id)).toEqual(['d', 'c', 'b', 'a']);
  });

  it('a three-way cycle falls through to the next criterion; full ties share a rank', () => {
    const cyc = [r('a', 'b', 1, 0, 'a'), r('b', 'c', 5, 0, 'b'), r('c', 'a', 2, 0, 'c')];
    const s = computeStandings(['a', 'b', 'c'], cyc);
    expect(s.map((x) => x.id)).toEqual(['b', 'a', 'c']);
    const t = computeStandings(['a', 'b', 'c'], [r('a', 'b', 5, 0, 'a', 1, 9), r('b', 'c', 5, 0, 'b', 1, 9), r('c', 'a', 5, 0, 'c', 1, 9)], { tieBreakers: ['points', 'technical_points'] });
    expect(t.map((x) => x.rank)).toEqual([1, 1, 1]);
  });

  it('counts draws, wins, losses, scores and technical points', () => {
    const s = computeStandings(['a', 'b', 'c'], [r('a', 'b', 3, 1, 'a', 2, 0), r('a', 'c', 2, 2, null), r('b', 'c', 0, 4, 'c')]);
    expect(s.map((x) => x.id)).toEqual(['c', 'a', 'b']);
    expect(s.find((x) => x.id === 'a')).toMatchObject({ played: 2, wins: 1, draws: 1, losses: 0, points: 4, scoreFor: 5, scoreAgainst: 3, difference: 2, technical: 2 });
  });

  it('uses custom scoring', () => {
    const s = computeStandings(['a', 'b'], [r('a', 'b', 1, 0, 'a')], { rules: { win: 2, draw: 1, loss: 0 } });
    expect(s[0]).toMatchObject({ id: 'a', points: 2 });
  });
});

describe('elimination placements', () => {
  it('champion, finalist, semi-final losers share 3rd', () => {
    const plan = generateSingleElimination(entries(4));
    const [s1, s2, fin] = plan.matches;
    const ms = [
      { ...s1, winner: s1.one },
      { ...s2, winner: s2.two },
      { ...fin, one: s1.one, two: s2.two, winner: s1.one },
    ];
    const ranks = eliminationPlacements(plan, ms);
    expect(ranks.get(s1.one!)).toBe(1);
    expect(ranks.get(s2.two!)).toBe(2);
    expect(ranks.get(s1.two!)).toBe(3);
    expect(ranks.get(s2.one!)).toBe(3);
  });
});

describe('club separation with byes', () => {
  it('5 athletes (3 clubmates, 2 from another club): the only real match is never between clubmates, for any draw', () => {
    const clubs = ['B', 'A', 'B', 'A', 'B'];
    for (let k = 0; k < 200; k++) {
      const es = clubs.map((club, i) => ({ id: `r${i}`, club }));
      const plan = generateSingleElimination(es, { shuffleSeed: `seed-${k}` });
      const real = plan.matches.filter((m) => m.round === 1 && m.one && m.two);
      expect(real).toHaveLength(1);
      const club = (id?: string) => clubs[Number(id!.slice(1))];
      expect(club(real[0].one)).not.toBe(club(real[0].two));
    }
  });
});
