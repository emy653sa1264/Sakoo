/**
 * Pure bracket generation and standings. Deterministic: the same entries and options always give the same plan.
 * Entry ids are opaque strings (registration ids).
 */

export const CompetitionFormats = ['single_elimination', 'round_robin', 'auto'] as const;
export type CompetitionFormat = (typeof CompetitionFormats)[number];
export type BracketFormat = Exclude<CompetitionFormat, 'auto'>;

export const TieBreakers = ['points', 'head_to_head', 'point_difference', 'technical_points', 'wins'] as const;
export type TieBreaker = (typeof TieBreakers)[number];
export const TieBreakerLabels: Record<TieBreaker, string> = {
  points: 'امتیاز کل',
  head_to_head: 'نتیجه رودررو',
  point_difference: 'اختلاف امتیاز',
  technical_points: 'امتیاز فنی',
  wins: 'تعداد برد',
};
export const DEFAULT_TIE_BREAKERS: TieBreaker[] = ['points', 'head_to_head', 'point_difference', 'technical_points'];

export interface BracketEntry {
  id: string;
  club?: string;
  /** Lower = stronger. Unseeded entries come after seeded ones. */
  seed?: number;
}

export interface PlannedMatch {
  round: number;
  /** 1-based within the round. */
  number: number;
  one?: string;
  two?: string;
  /** Round-1 match with an empty side: the other entry advances without playing. */
  bye?: boolean;
  /** Set for byes only. */
  winner?: string;
  /** Where the winner goes (single elimination). */
  next?: { round: number; number: number; slot: 1 | 2 };
}

export interface BracketPlan {
  format: BracketFormat;
  /** Elimination: bracket capacity (power of two). Round robin: number of entries. */
  size: number;
  rounds: number;
  byes: number;
  matches: PlannedMatch[];
}

export const nextPowerOfTwo = (n: number) => {
  let p = 1;
  while (p < n) p *= 2;
  return p;
};

/** 32-bit FNV-1a, used for the reproducible draw. */
function hash(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h >>> 0;
}

/** Seeded entries first (by seed), then the rest in a reproducible pseudo-random order (or input order without `shuffleSeed`). */
export function orderEntries(entries: BracketEntry[], shuffleSeed?: string): BracketEntry[] {
  return entries
    .map((e, i) => ({ e, i }))
    .sort((a, b) => {
      const sa = a.e.seed ?? Infinity;
      const sb = b.e.seed ?? Infinity;
      if (sa !== sb) return sa < sb ? -1 : 1;
      if (shuffleSeed !== undefined) {
        const ha = hash(`${shuffleSeed}:${a.e.id}`);
        const hb = hash(`${shuffleSeed}:${b.e.id}`);
        if (ha !== hb) return ha - hb;
      }
      return a.i - b.i;
    })
    .map((x) => x.e);
}

/** Standard seed positions: 8 -> [1,8,4,5,2,7,3,6] (neighbours meet in round 1; seeds 1 and 2 meet only in the final). */
export function seedOrder(size: number): number[] {
  let order = [1];
  while (order.length < size) {
    const n = order.length * 2;
    order = order.flatMap((s) => [s, n + 1 - s]);
  }
  return order;
}

const sameClub = (a?: BracketEntry, b?: BracketEntry) => !!a?.club && !!b?.club && a.club === b.club;

/**
 * Single elimination for any n >= 2: capacity = next power of two, the missing places are byes handed to the top
 * seeds, entries of one club are kept apart in round 1 where possible, byes are resolved up front.
 */
export function generateSingleElimination(entries: BracketEntry[], opts: { shuffleSeed?: string } = {}): BracketPlan {
  const n = entries.length;
  if (n < 2) return { format: 'single_elimination', size: n, rounds: 0, byes: 0, matches: [] };
  const sorted = orderEntries(entries, opts.shuffleSeed);
  const size = nextPowerOfTwo(n);
  const rounds = Math.log2(size);
  const slots: (BracketEntry | undefined)[] = seedOrder(size).map((s) => sorted[s - 1]);

  // Club separation: swap a conflicting round-1 side with a real athlete of another pair that resolves it. Bye pairs stay put.
  const pairs = size / 2;
  const real = (p: number) => !!slots[2 * p] && !!slots[2 * p + 1];
  for (let pass = 0; pass < n; pass++) {
    let changed = false;
    for (let p = 0; p < pairs; p++) {
      if (!real(p) || !sameClub(slots[2 * p], slots[2 * p + 1])) continue;
      outer: for (let q = pairs - 1; q >= 0; q--) {
        if (q === p) continue;
        for (const [a, b] of [[2 * p + 1, 2 * q], [2 * p + 1, 2 * q + 1]] as const) {
          const mine = slots[a]!;
          const theirs = slots[b];
          if (!theirs) continue;
          const partnerOfB = slots[b % 2 === 0 ? b + 1 : b - 1];
          const partnerOfA = slots[2 * p]!;
          // A bye pair may also be used (the bye then passes to the other athlete) but never at the cost of a seeded athlete.
          if (!partnerOfB && (mine.seed !== undefined || theirs.seed !== undefined)) continue;
          if (!sameClub(theirs, partnerOfA) && !sameClub(mine, partnerOfB)) {
            slots[a] = theirs;
            slots[b] = mine;
            changed = true;
            break outer;
          }
        }
      }
    }
    if (!changed) break;
  }

  const matches: PlannedMatch[] = [];
  for (let r = 1; r <= rounds; r++) {
    const count = size / 2 ** r;
    for (let i = 0; i < count; i++) {
      const m: PlannedMatch = { round: r, number: i + 1 };
      if (r < rounds) m.next = { round: r + 1, number: Math.floor(i / 2) + 1, slot: i % 2 === 0 ? 1 : 2 };
      if (r === 1) {
        m.one = slots[2 * i]?.id;
        m.two = slots[2 * i + 1]?.id;
      }
      matches.push(m);
    }
  }
  const at = (r: number, num: number) => matches.find((m) => m.round === r && m.number === num)!;
  let byes = 0;
  for (const m of matches.filter((x) => x.round === 1)) {
    if (m.one && m.two) continue;
    byes++;
    m.bye = true;
    m.winner = m.one ?? m.two;
    if (m.next && m.winner) at(m.next.round, m.next.number)[m.next.slot === 1 ? 'one' : 'two'] = m.winner;
  }
  return { format: 'single_elimination', size, rounds, byes, matches };
}

/** Round robin by the circle method: every pair meets exactly once; an odd count gives one rest per round (no match recorded). */
export function generateRoundRobin(entries: BracketEntry[], opts: { shuffleSeed?: string } = {}): BracketPlan {
  const sorted = orderEntries(entries, opts.shuffleSeed);
  const n = sorted.length;
  if (n < 2) return { format: 'round_robin', size: n, rounds: 0, byes: 0, matches: [] };
  const ring: (string | null)[] = sorted.map((e) => e.id);
  if (n % 2 === 1) ring.push(null);
  const m = ring.length;
  const matches: PlannedMatch[] = [];
  for (let r = 0; r < m - 1; r++) {
    let number = 0;
    for (let i = 0; i < m / 2; i++) {
      const a = ring[i];
      const b = ring[m - 1 - i];
      if (a === null || b === null) continue;
      matches.push({ round: r + 1, number: ++number, one: a, two: b });
    }
    ring.splice(1, 0, ring.pop() as string | null);
  }
  return { format: 'round_robin', size: n, rounds: m - 1, byes: 0, matches };
}

/** `auto`: round robin up to `roundRobinMax` entries, else single elimination. */
export function generateBracket(entries: BracketEntry[], opts: { format?: CompetitionFormat; roundRobinMax?: number; shuffleSeed?: string } = {}): BracketPlan {
  const format = opts.format ?? 'auto';
  const rr = format === 'round_robin' || (format === 'auto' && entries.length <= (opts.roundRobinMax ?? 5));
  return rr ? generateRoundRobin(entries, opts) : generateSingleElimination(entries, opts);
}

// ── results ────────────────────────────────────────────────────────────────

export interface ScoringRules {
  win: number;
  draw: number;
  loss: number;
}
export const DEFAULT_SCORING: ScoringRules = { win: 3, draw: 1, loss: 0 };

export interface ConfirmedResult {
  one: string;
  two: string;
  scoreOne: number;
  scoreTwo: number;
  technicalOne?: number;
  technicalTwo?: number;
  /** null = draw. */
  winner: string | null;
}

export interface StandingRow {
  id: string;
  rank: number;
  played: number;
  wins: number;
  draws: number;
  losses: number;
  scoreFor: number;
  scoreAgainst: number;
  difference: number;
  technical: number;
  points: number;
}

const blank = (id: string): StandingRow => ({ id, rank: 0, played: 0, wins: 0, draws: 0, losses: 0, scoreFor: 0, scoreAgainst: 0, difference: 0, technical: 0, points: 0 });

function tally(ids: string[], results: ConfirmedResult[], rules: ScoringRules): Map<string, StandingRow> {
  const rows = new Map(ids.map((id) => [id, blank(id)]));
  for (const r of results) {
    const a = rows.get(r.one);
    const b = rows.get(r.two);
    if (!a || !b) continue;
    for (const [me, mine, theirs, tech] of [
      [a, r.scoreOne, r.scoreTwo, r.technicalOne ?? 0],
      [b, r.scoreTwo, r.scoreOne, r.technicalTwo ?? 0],
    ] as const) {
      me.played++;
      me.scoreFor += mine;
      me.scoreAgainst += theirs;
      me.technical += tech;
      if (r.winner === null) {
        me.draws++;
        me.points += rules.draw;
      } else if (r.winner === (me === a ? r.one : r.two)) {
        me.wins++;
        me.points += rules.win;
      } else {
        me.losses++;
        me.points += rules.loss;
      }
    }
  }
  for (const row of rows.values()) row.difference = row.scoreFor - row.scoreAgainst;
  return rows;
}

/**
 * League table. Order = the tie-breakers exactly as configured (the first normally `points`): groups equal on one
 * criterion are split by the next; `head_to_head` is the points earned in matches among the tied entries only.
 * Entries still equal after the last criterion share a rank (1, 2, 2, 4).
 */
export function computeStandings(ids: string[], results: ConfirmedResult[], opts: { rules?: ScoringRules; tieBreakers?: TieBreaker[] } = {}): StandingRow[] {
  const rules = opts.rules ?? DEFAULT_SCORING;
  const criteria = opts.tieBreakers?.length ? opts.tieBreakers : DEFAULT_TIE_BREAKERS;
  const rows = tally(ids, results, rules);

  const value = (c: TieBreaker, id: string, group: string[]): number => {
    const row = rows.get(id)!;
    switch (c) {
      case 'points': return row.points;
      case 'wins': return row.wins;
      case 'point_difference': return row.difference;
      case 'technical_points': return row.technical;
      case 'head_to_head': {
        const set = new Set(group);
        return tally(group, results.filter((r) => set.has(r.one) && set.has(r.two)), rules).get(id)!.points;
      }
    }
  };
  const split = (group: string[], rest: TieBreaker[]): string[][] => {
    if (group.length <= 1 || rest.length === 0) return [group];
    const [c, ...tail] = rest;
    const vals = new Map(group.map((id) => [id, value(c, id, group)]));
    const distinct = [...new Set(vals.values())].sort((a, b) => b - a);
    return distinct.flatMap((v) => split(group.filter((id) => vals.get(id) === v), tail));
  };

  const out: StandingRow[] = [];
  let position = 1;
  for (const g of split([...ids], criteria)) {
    for (const id of [...g].sort()) out.push({ ...rows.get(id)!, rank: position });
    position += g.length;
  }
  return out;
}

/**
 * Final places of a finished single-elimination bracket: champion 1, finalist 2, semi-final losers 3 (joint),
 * quarter-final losers 5 (joint) and so on. Only matches with a winner count; byes never produce a loser.
 */
export function eliminationPlacements(plan: Pick<BracketPlan, 'rounds'>, matches: { round: number; one?: string; two?: string; winner?: string | null; bye?: boolean }[]): Map<string, number> {
  const ranks = new Map<string, number>();
  for (const m of matches) {
    if (m.bye || !m.winner || !m.one || !m.two) continue;
    const loser = m.winner === m.one ? m.two : m.one;
    ranks.set(loser, m.round === plan.rounds ? 2 : 2 ** (plan.rounds - m.round) + 1);
    if (m.round === plan.rounds) ranks.set(m.winner, 1);
  }
  return ranks;
}
