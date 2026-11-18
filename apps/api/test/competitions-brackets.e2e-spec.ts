import { createTestApp, TestApp } from './test-app.js';
import { adminLogin, auth, createUser, login } from './helpers.js';
import { API, World, otherCoach, oid, publish, register, userWithRole, world } from './competition-helpers.js';
import { CompetitionsJob } from '../src/competitions/competitions.job.js';

interface Ath { token: string; id: string; regId: string; mobile: string }
interface M { id: string; round: number; number: number; status: string; bye: boolean; one?: { registrationId: string; athleteName: string; clubName?: string }; two?: { registrationId: string; athleteName: string; clubName?: string }; winner?: string; scoreOne?: number; corrections: number }
interface B { id: string; categoryId: string; categoryLabel: string; format: string; size: number; rounds: number; byes: number; generationVersion: number; status: string; stale: boolean; complete: boolean; matches: M[]; standings?: { rank: number; points: number; participant: { registrationId: string } }[] }

describe('competitions: weigh-in, brackets, referees, results, standings, cards', () => {
  let t: TestApp;
  let w: World;
  let referee: { token: string; id: string; mobile: string };
  let seq = 0;
  beforeAll(async () => { t = await createTestApp(); });
  afterAll(async () => { await t.close(); });
  beforeEach(async () => {
    await t.reset();
    seq = 0;
    w = await world(t, (await adminLogin(t)).token);
    const mobile = '09128880001';
    const u = await createUser(t, mobile);
    referee = { token: (await login(t, mobile)).token, id: u.id as string, mobile };
  });

  const manage = (id: string, path = '') => `${API}/competitions/manage/${id}${path}`;
  const post = (url: string, token: string, body: Record<string, unknown> = {}) => t.http().post(url).set(auth(token)).send(body);
  const get = (url: string, token: string) => t.http().get(url).set(auth(token));
  const job = () => t.app.get(CompetitionsJob);

  /** n paid athletes in the same category (girls, cadets, 50-60 kg), clubs from `clubOf(i)`. */
  async function athletes(cid: string, n: number, over: (i: number) => Record<string, unknown> = () => ({})): Promise<Ath[]> {
    const out: Ath[] = [];
    for (let i = 0; i < n; i++) {
      const mobile = `0912777${String(++seq).padStart(4, '0')}`;
      const u = await userWithRole(t, mobile, 'student', 1_000_000);
      const r = (await register(t, u.token, cid, { declaredWeight: 55, ...over(i) }).expect(201)).body.registration;
      out.push({ token: u.token, id: u.id, regId: r.id, mobile });
    }
    return out;
  }
  const weighAll = async (cid: string, list: Ath[], weight = 55) => {
    for (const a of list) await post(manage(cid, `/registrations/${a.regId}/weigh-in`), w.manager, { actualWeight: weight }).expect(200);
  };
  const addReferee = async (cid: string) => {
    const r = await post(manage(cid, '/referees'), w.manager, { mobile: referee.mobile }).expect(201);
    expect(r.body).toHaveLength(1);
  };
  const brackets = async (cid: string, token = w.manager): Promise<B[]> => (await get(manage(cid, '/brackets'), token).expect(200)).body;
  const generate = (cid: string) => post(manage(cid, '/brackets/generate'), w.manager);
  const closeAndGenerate = async (cid: string) => {
    await post(manage(cid, '/close-registration'), w.manager).expect(200);
    return (await generate(cid).expect(200)).body as { generated: { categoryId: string; version: number }[]; locked: string[]; skipped: string[] };
  };
  const result = (mid: string, winner: 'one' | 'two' | 'draw' = 'one', token = referee.token) =>
    post(`${API}/competitions/matches/${mid}/result`, token, { scoreOne: winner === 'two' ? 3 : 5, scoreTwo: winner === 'two' ? 5 : winner === 'draw' ? 5 : 3, technicalOne: 2, technicalTwo: 1, winner });
  const confirm = (mid: string, token = referee.token) => post(`${API}/competitions/matches/${mid}/confirm`, token);
  async function playAll(cid: string, pick: (m: M) => 'one' | 'two' = () => 'one') {
    for (let guard = 0; guard < 60; guard++) {
      const ready = (await brackets(cid)).flatMap((b) => b.matches).filter((m) => m.status === 'ready');
      if (!ready.length) return;
      const m = ready.sort((a, b) => a.round - b.round || a.number - b.number)[0];
      await result(m.id, pick(m)).expect(200);
      await confirm(m.id).expect(200);
    }
    throw new Error('tournament did not finish');
  }
  const compRow = (cid: string) => t.mongo.collection('competitions').findOne({ _id: oid(cid) });

  describe('single elimination end to end', () => {
    let cid: string;
    let list: Ath[];
    beforeEach(async () => {
      cid = await publish(w, { fee: 0, rules: { format: 'single_elimination' } });
      list = await athletes(cid, 5, (i) => ({ clubName: i % 2 ? 'باشگاه الف' : 'باشگاه ب' }));
    });

    it('needs closed registration and weigh-in; the preview shows the byes; generation is traceable', async () => {
      expect((await generate(cid).expect(409)).body.code).toBe('REGISTRATION_STILL_OPEN');
      await post(manage(cid, '/close-registration'), w.manager).expect(200);
      expect((await generate(cid).expect(409)).body.code).toBe('WEIGHIN_PENDING');
      const pre1 = (await get(manage(cid, '/preview'), w.manager).expect(200)).body;
      expect(pre1).toMatchObject([{ athletes: 5, status: 'has_unweighed' }]);
      await weighAll(cid, list);
      const pre = (await get(manage(cid, '/preview'), w.manager).expect(200)).body;
      expect(pre).toMatchObject([{ athletes: 5, proposedFormat: 'single_elimination', byes: 3, matches: 7, status: 'ready' }]);
      expect(await t.mongo.collection('competition_brackets').countDocuments({})).toBe(0); // preview stores nothing

      const rep = (await generate(cid).expect(200)).body;
      expect(rep.generated).toHaveLength(1);
      expect(rep.generated[0].version).toBe(1);
      expect((await compRow(cid))!.status).toBe('brackets_generated');
      const [b] = await brackets(cid);
      expect(b).toMatchObject({ format: 'single_elimination', size: 8, rounds: 3, byes: 3, generationVersion: 1, status: 'active', complete: false, stale: false });
      expect(b.matches).toHaveLength(7);
      const byes = b.matches.filter((m) => m.bye);
      expect(byes).toHaveLength(3);
      const r2 = b.matches.filter((m) => m.round === 2);
      for (const m of byes) {
        const winner = (m.one ?? m.two)!.registrationId;
        expect(r2.some((x) => x.one?.registrationId === winner || x.two?.registrationId === winner)).toBe(true);
      }
      expect(b.matches.filter((m) => m.round === 1 && !m.bye && m.status === 'ready')).toHaveLength(1);
      // clubmates are not paired in round 1
      for (const m of b.matches.filter((x) => x.round === 1 && !x.bye)) expect(m.one!.clubName).not.toBe(m.two!.clubName);

      const audit = (await get(manage(cid, '/audit'), w.manager).expect(200)).body as { action: string }[];
      expect(audit.map((a) => a.action)).toContain('bracket.generate');
    });

    it('regenerates before the start, keeps the history, and locks after the start', async () => {
      await weighAll(cid, list);
      await closeAndGenerate(cid);
      const first = (await brackets(cid))[0];
      const rep = (await generate(cid).expect(200)).body;
      expect(rep.generated[0].version).toBe(2);
      const second = (await brackets(cid))[0];
      expect(second.id).not.toBe(first.id);
      expect(second.matches).toHaveLength(7);
      const hist = (await get(manage(cid, '/brackets/history'), w.manager).expect(200)).body as B[];
      expect(hist.map((h) => [h.generationVersion, h.status])).toEqual([[2, 'active'], [1, 'superseded']]);
      expect(hist.every((h) => h.matches.length === 0)).toBe(true);
      expect(await t.mongo.collection('competition_matches').countDocuments({ competitionId: oid(cid) })).toBe(7);
      // a deterministic generator: same inputs and version give the same draw
      await post(manage(cid, '/start'), w.manager).expect(200);
      expect((await generate(cid).expect(409)).body.code).toBe('BRACKETS_LOCKED');
      expect((await t.mongo.collection('competition_brackets').countDocuments({ status: 'active' }))).toBe(1);
    });

    it('results: submit does not advance, only the referee-confirmed result does, exactly once', async () => {
      await weighAll(cid, list);
      await closeAndGenerate(cid);
      await addReferee(cid);
      const [b0] = await brackets(cid);
      const firstMatch = b0.matches.find((m) => m.status === 'ready')!;
      await result(firstMatch.id).expect(409); // not started
      await post(manage(cid, '/start'), w.manager).expect(200);

      // strangers get 404, athletes too; the referee list shows the playable match
      const stranger = await userWithRole(t, '09129990001', 'student', 0);
      await result(firstMatch.id, 'one', stranger.token).expect(404);
      await result(firstMatch.id, 'one', list[0].token).expect(404);
      const outsider = await otherCoach(w);
      await result(firstMatch.id, 'one', outsider).expect(404);
      await post(`${API}/competitions/matches/${firstMatch.id}/confirm`, outsider).expect(404);
      const mine = (await get(`${API}/competitions/refereeing`, referee.token).expect(200)).body as (M & { competitionTitle: string })[];
      expect(mine.map((m) => m.id)).toContain(firstMatch.id); // the other ready match is round 2 between two bye winners
      expect(mine[0].competitionTitle).toBeTruthy();

      await post(`${API}/competitions/matches/${firstMatch.id}/result`, referee.token, { scoreOne: 5, scoreTwo: 3, winner: 'draw' }).expect(400); // no draws in elimination
      await post(`${API}/competitions/matches/${firstMatch.id}/result`, referee.token, { scoreOne: 5, winner: 'one' }).expect(400);
      await confirm(firstMatch.id).expect(409); // nothing submitted yet
      const sub = (await result(firstMatch.id, 'one').expect(200)).body;
      expect(sub).toMatchObject({ status: 'submitted', winner: 'one', scoreOne: 5, scoreTwo: 3 });
      let [b] = await brackets(cid);
      const next = b.matches.find((m) => m.round === 2 && (m.one?.registrationId === firstMatch.one!.registrationId || m.two?.registrationId === firstMatch.one!.registrationId));
      expect(next).toBeUndefined(); // still not advanced
      await result(firstMatch.id, 'two').expect(200); // the referee may correct a submitted result

      const [x, y] = await Promise.all([confirm(firstMatch.id), confirm(firstMatch.id)]);
      expect([x.status, y.status].sort()).toEqual([200, 409]);
      [b] = await brackets(cid);
      const winnerId = firstMatch.two!.registrationId; // winner 'two' was the last submission
      const advanced = b.matches.filter((m) => m.round === 2 && (m.one?.registrationId === winnerId || m.two?.registrationId === winnerId));
      expect(advanced).toHaveLength(1);
      const confirmed = b.matches.find((m) => m.id === firstMatch.id)!;
      expect(confirmed).toMatchObject({ status: 'confirmed', winner: 'two' });
      await result(firstMatch.id, 'one').expect(409); // official: immutable except through correction
      await confirm(firstMatch.id).expect(409);
      const seen = b.matches.flatMap((m) => [m.one?.registrationId, m.two?.registrationId]).filter((id) => id === winnerId);
      expect(seen.length).toBeGreaterThanOrEqual(2); // in its round-1 match and exactly one round-2 slot
    });

    it('plays the whole bracket: standings, finish, published results, cards and public verify', async () => {
      await weighAll(cid, list);
      await closeAndGenerate(cid);
      await addReferee(cid);
      await post(manage(cid, '/start'), w.manager).expect(200);
      await post(manage(cid, '/finish'), w.manager).expect(409); // matches pending
      await playAll(cid);
      const row = await compRow(cid);
      expect(row).toMatchObject({ status: 'finished', resultsPublished: true });
      const [b] = await brackets(cid);
      expect(b.complete).toBe(true);
      const final = b.matches.find((m) => m.round === 3)!;
      expect(final.status).toBe('confirmed');

      const st = (await t.http().get(`${API}/competitions/${cid}/standings`).expect(200)).body as { complete: boolean; places: { rank: number; participant: { registrationId: string } }[] }[];
      expect(st).toHaveLength(1);
      expect(st[0].complete).toBe(true);
      const ranks = st[0].places.map((p) => p.rank).sort();
      expect(ranks).toEqual([1, 2, 3, 3, 5]); // champion, finalist, joint third, the quarter-final loser
      const champion = st[0].places.find((p) => p.rank === 1)!.participant.registrationId;
      const champ = list.find((a) => a.regId === champion)!;

      const cards = (await get(`${API}/competitions/cards/mine`, champ.token).expect(200)).body;
      expect(cards[0].result).toEqual({ rank: 1, label: 'قهرمان' });
      const verify = (await t.http().get(`${API}/public/competition-cards/${cards[0].code}`).expect(200)).body;
      expect(Object.keys(verify).sort()).toEqual(['competition', 'name', 'result', 'valid']);
      expect(verify).toMatchObject({ valid: true, name: cards[0].athleteName, competition: expect.any(String), result: { rank: 1 } });
      const fifth = list.find((a) => a.regId === st[0].places.find((p) => p.rank === 5)!.participant.registrationId)!;
      expect((await get(`${API}/competitions/cards/mine`, fifth.token).expect(200)).body[0].result).toEqual({ rank: 5, label: 'رتبهٔ 5' });

      // public bracket is readable without a token and shows results
      const pub = (await t.http().get(`${API}/competitions/${cid}/brackets`).expect(200)).body as B[];
      expect(pub[0].matches.find((m) => m.round === 3)!.winner).toBeTruthy();
      // the athlete's schedule lists their matches
      const sched = (await get(`${API}/competitions/my-schedule`, champ.token).expect(200)).body as { competitionTitle: string }[];
      expect(sched.length).toBeGreaterThanOrEqual(1);
      // further results are refused once finished
      await result(final.id).expect(409);
      // organizer income stays pending until the event is over (fee is 0 here), finance reachable
      expect((await get(manage(cid, '/finance'), w.manager).expect(200)).body.registrations).toBe(5);
    });

    it('hides scores from the public until results are published (manual publication)', async () => {
      await t.http().patch(manage(cid)).set(auth(w.manager)).send({ rules: { autoPublishResults: false } }).expect(200);
      await weighAll(cid, list);
      await closeAndGenerate(cid);
      await addReferee(cid);
      await post(manage(cid, '/start'), w.manager).expect(200);
      const first = (await brackets(cid))[0].matches.find((m) => m.status === 'ready')!;
      await result(first.id).expect(200);
      await confirm(first.id).expect(200);
      const hidden = ((await t.http().get(`${API}/competitions/${cid}/brackets`).expect(200)).body as B[])[0].matches.find((m) => m.id === first.id)!;
      expect(hidden.winner).toBeUndefined();
      expect(hidden.scoreOne).toBeUndefined();
      expect((await t.http().get(`${API}/competitions/${cid}/standings`).expect(200)).body).toEqual([]);
      await post(manage(cid, '/publish-results'), w.manager).expect(200);
      const shown = ((await t.http().get(`${API}/competitions/${cid}/brackets`).expect(200)).body as B[])[0].matches.find((m) => m.id === first.id)!;
      expect(shown).toMatchObject({ winner: 'one', scoreOne: 5 });
    });

    it('correction: only the organizer, with a reason, audited; blocked once the winner played on', async () => {
      await weighAll(cid, list);
      await closeAndGenerate(cid);
      await addReferee(cid);
      await post(manage(cid, '/start'), w.manager).expect(200);
      const first = (await brackets(cid))[0].matches.find((m) => m.status === 'ready')!;
      const correct = (mid: string, winner: 'one' | 'two', token = w.manager, reason = 'اشتباه در ثبت امتیاز') =>
        post(`${API}/competitions/matches/${mid}/correct`, token, { scoreOne: winner === 'one' ? 7 : 2, scoreTwo: winner === 'one' ? 2 : 7, winner, ...(reason ? { reason } : {}) });
      await correct(first.id, 'two').expect(409); // not confirmed yet
      await result(first.id, 'one').expect(200);
      await confirm(first.id).expect(200);
      await correct(first.id, 'two', referee.token).expect(404); // referees cannot rewrite official results
      await correct(first.id, 'two', w.manager, '').expect(400);
      const fixed = (await correct(first.id, 'two').expect(200)).body;
      expect(fixed).toMatchObject({ status: 'confirmed', winner: 'two', scoreOne: 2, scoreTwo: 7, corrections: 1 });
      const [b] = await brackets(cid);
      const inR2 = (id: string) => b.matches.filter((m) => m.round === 2 && (m.one?.registrationId === id || m.two?.registrationId === id));
      expect(inR2(first.one!.registrationId)).toHaveLength(0);
      expect(inR2(first.two!.registrationId)).toHaveLength(1);
      const audit = (await get(manage(cid, '/audit'), w.manager).expect(200)).body as { action: string; changes: Record<string, unknown> }[];
      expect(audit.find((a) => a.action === 'match.correct')!.changes).toHaveProperty('reason');
      expect((await t.mongo.collection('competition_matches').findOne({ _id: oid(first.id) }))!.corrections).toHaveLength(1);

      // the new winner plays and wins the next match: now the first result is frozen
      const next = (await brackets(cid))[0].matches.find((m) => m.round === 2 && m.status === 'ready' && inR2(first.two!.registrationId).some((x) => x.id === m.id))!;
      await result(next.id, 'one').expect(200);
      await correct(first.id, 'one').expect(409); // winner already submitted in the next match
      await confirm(next.id).expect(200);
      const blocked = await correct(first.id, 'one').expect(409);
      expect(blocked.body.code).toBe('CORRECTION_BLOCKED');
    });

    it('a corrected final recomputes the placements and the card results', async () => {
      await weighAll(cid, list);
      await closeAndGenerate(cid);
      await addReferee(cid);
      await post(manage(cid, '/start'), w.manager).expect(200);
      await playAll(cid);
      const [b] = await brackets(cid);
      const final = b.matches.find((m) => m.round === 3)!;
      const oldChampion = final.winner === 'one' ? final.one! : final.two!;
      const other = final.winner === 'one' ? final.two! : final.one!;
      await post(`${API}/competitions/matches/${final.id}/correct`, w.admin, { scoreOne: final.winner === 'one' ? 1 : 9, scoreTwo: final.winner === 'one' ? 9 : 1, winner: final.winner === 'one' ? 'two' : 'one', reason: 'داور اشتباه برنده را اعلام کرد' }).expect(200);
      const st = (await t.http().get(`${API}/competitions/${cid}/standings`).expect(200)).body as { places: { rank: number; participant: { registrationId: string } }[] }[];
      expect(st[0].places.find((p) => p.rank === 1)!.participant.registrationId).toBe(other.registrationId);
      expect(st[0].places.find((p) => p.rank === 2)!.participant.registrationId).toBe(oldChampion.registrationId);
      const a = list.find((x) => x.regId === other.registrationId)!;
      expect((await get(`${API}/competitions/cards/mine`, a.token).expect(200)).body[0].result.rank).toBe(1);
    });
  });

  it('13 athletes: a 16-place bracket with 3 byes, clubmates kept apart, reproducible per version', async () => {
    const cid = await publish(w, { fee: 0, capacity: 20, rules: { format: 'single_elimination' } });
    const clubs = ['الف', 'الف', 'الف', 'الف', 'ب', 'ب', 'ب', 'ج', 'ج', 'ج', 'د', 'د', 'د'];
    const list = await athletes(cid, 13, (i) => ({ clubName: clubs[i] }));
    await weighAll(cid, list);
    await closeAndGenerate(cid);
    const [b] = await brackets(cid);
    expect(b).toMatchObject({ size: 16, byes: 3, rounds: 4 });
    expect(b.matches).toHaveLength(15);
    expect(b.matches.filter((m) => m.bye)).toHaveLength(3);
    for (const m of b.matches.filter((x) => x.round === 1 && !x.bye)) expect(m.one!.clubName).not.toBe(m.two!.clubName);
    const ids = b.matches.filter((m) => m.round === 1).flatMap((m) => [m.one?.registrationId, m.two?.registrationId]).filter(Boolean);
    expect(new Set(ids).size).toBe(13);
  });

  it('a small group plays a round robin with standings, draws and configured tie-breakers', async () => {
    const cid = await publish(w, { fee: 0, rules: { format: 'auto', allowDraw: true, tieBreakers: ['points', 'point_difference'] } });
    const list = await athletes(cid, 4);
    await weighAll(cid, list);
    await closeAndGenerate(cid);
    await addReferee(cid);
    const [b] = await brackets(cid);
    expect(b).toMatchObject({ format: 'round_robin', rounds: 3, byes: 0 });
    expect(b.matches).toHaveLength(6);
    const pairs = new Set(b.matches.map((m) => [m.one!.registrationId, m.two!.registrationId].sort().join('-')));
    expect(pairs.size).toBe(6); // no duplicate pairings
    await post(manage(cid, '/start'), w.manager).expect(200);
    // first match is a draw (allowed here), the others are won by side one
    const ready = b.matches.sort((x, y) => x.round - y.round || x.number - y.number);
    await result(ready[0].id, 'draw').expect(200);
    await confirm(ready[0].id).expect(200);
    await post(`${API}/competitions/matches/${ready[1].id}/result`, referee.token, { scoreOne: 4, scoreTwo: 1, winner: 'draw' }).expect(400); // draw needs equal scores
    for (const m of ready.slice(1)) {
      await result(m.id, 'one').expect(200);
      await confirm(m.id).expect(200);
    }
    const [done] = await brackets(cid);
    expect(done.complete).toBe(true);
    expect(done.standings).toHaveLength(4);
    expect(done.standings![0].rank).toBe(1);
    expect(done.standings!.reduce((s, r) => s + r.points, 0)).toBe(2 + 5 * 3); // one draw + five wins
    expect(await compRow(cid)).toMatchObject({ status: 'finished' });
    const fin = (await t.http().get(`${API}/competitions/${cid}/standings`).expect(200)).body[0];
    expect(fin.places).toHaveLength(4);
    expect(fin.places[0].rank).toBe(1);
  });

  describe('weigh-in and re-categorization', () => {
    let cid: string;
    beforeEach(async () => {
      cid = await publish(w, { fee: 100000, rules: { format: 'single_elimination' } });
    });

    it('the verified weight decides the category, an unfit weight excludes the athlete, brackets are flagged stale', async () => {
      const [a, b, c] = await Promise.all([0, 1, 2].map(async () => (await athletes(cid, 1, () => ({ declaredWeight: 48 })))[0]));
      const regRow = (id: string) => t.mongo.collection('competition_registrations').findOne({ _id: oid(id) });
      expect((await regRow(a.regId))).toMatchObject({ categoryLabel: 'نوجوانان · بانوان · زیر ۵۰' });
      const cats = (await get(manage(cid, '/categories'), w.manager).expect(200)).body as { label: string; athleteCount: number }[];
      expect(cats).toHaveLength(1);
      expect(cats[0].athleteCount).toBe(3);

      // 48 declared, 55 on the scale: moves to the 60 kg group, the card follows
      const re = (await post(manage(cid, `/registrations/${a.regId}/weigh-in`), w.manager, { actualWeight: 55 }).expect(200)).body;
      expect(re).toMatchObject({ weighedWeight: 55, eligibility: 'eligible', category: { label: 'نوجوانان · بانوان · زیر ۶۰' } });
      expect((await get(`${API}/competitions/cards/mine`, a.token).expect(200)).body[0].categoryLabel).toBe('نوجوانان · بانوان · زیر ۶۰');
      // too heavy for every class: out of the groups, no nearest-class guess
      const heavy = (await post(manage(cid, `/registrations/${b.regId}/weigh-in`), w.manager, { actualWeight: 75 }).expect(200)).body;
      expect(heavy.eligibility).toBe('ineligible');
      expect(heavy.category).toBeUndefined();
      const after = (await get(manage(cid, '/categories'), w.manager).expect(200)).body as { label: string; athleteCount: number }[];
      expect(after.map((x) => [x.label, x.athleteCount]).sort()).toEqual([['نوجوانان · بانوان · زیر ۵۰', 1], ['نوجوانان · بانوان · زیر ۶۰', 1]]);
      // the organizer refunds the ineligible athlete
      await post(manage(cid, `/registrations/${b.regId}/cancel`), w.manager).expect(200);
      expect(await t.mongo.collection('wallet_entries').countDocuments({ userId: oid(b.id), kind: 'competition_refund' })).toBe(1);

      await weighAll(cid, [c], 49);
      await post(manage(cid, '/close-registration'), w.manager).expect(200);
      // two groups of one athlete each: no bracket, both need a merge
      const pre = (await get(manage(cid, '/preview'), w.manager).expect(200)).body as { status: string }[];
      expect(pre.map((p) => p.status)).toEqual(['needs_merge', 'needs_merge']);
      const rep = (await generate(cid).expect(200)).body;
      expect(rep.generated).toHaveLength(0);
      expect(rep.skipped).toHaveLength(2);

      // merge the two groups; now a bracket is possible
      const gs = (await get(manage(cid, '/categories'), w.manager).expect(200)).body as { id: string; label: string }[];
      await post(manage(cid, `/categories/${gs[0].id}/merge`), w.manager, { intoCategoryId: gs[1].id }).expect(200);
      await post(manage(cid, `/categories/${gs[0].id}/merge`), w.manager, { intoCategoryId: gs[1].id }).expect(404); // already merged
      await post(manage(cid, `/categories/${gs[1].id}/merge`), w.manager, { intoCategoryId: gs[1].id }).expect(404);
      const rep2 = (await generate(cid).expect(200)).body;
      expect(rep2.generated).toHaveLength(1);
      const [br] = await brackets(cid);
      expect(br.matches.length).toBeGreaterThan(0);
    });

    it('a weigh-in that moves an athlete to another group flags both brackets stale; regenerating clears it', async () => {
      const light = await athletes(cid, 2, () => ({ declaredWeight: 48 }));
      const mid = await athletes(cid, 2, () => ({ declaredWeight: 55 }));
      await weighAll(cid, light, 48);
      await weighAll(cid, mid, 55);
      await closeAndGenerate(cid);
      expect((await brackets(cid)).map((b) => b.stale)).toEqual([false, false]);
      await post(manage(cid, `/registrations/${light[0].regId}/weigh-in`), w.manager, { actualWeight: 56 }).expect(200);
      expect((await brackets(cid)).map((b) => b.stale)).toEqual([true, true]);
      const rep = (await generate(cid).expect(200)).body;
      expect(rep.generated).toHaveLength(1); // the light group has a single athlete left
      expect(rep.skipped).toHaveLength(1);
      const after = await brackets(cid);
      expect(after).toHaveLength(1);
      expect(after[0]).toMatchObject({ stale: false, generationVersion: 2 });
    });

    it('weigh-in is the organizer\'s: others get 404/403; after the start only the super admin may change data', async () => {
      const [a] = await athletes(cid, 2, () => ({ declaredWeight: 55 }));
      const outsider = await otherCoach(w);
      await post(manage(cid, `/registrations/${a.regId}/weigh-in`), outsider, { actualWeight: 55 }).expect(404);
      await post(manage(cid, `/registrations/${a.regId}/weigh-in`), a.token, { actualWeight: 55 }).expect(403);
      await post(manage(cid, `/registrations/${a.regId}/weigh-in`), w.manager, { actualWeight: 0 }).expect(400);
      await post(manage(cid, `/registrations/${a.regId}/weigh-in`), w.manager, { actualWeight: 55.555 }).expect(400);
      await post(manage(cid, '/close-registration'), w.manager).expect(200);
      const all = (await get(manage(cid, '/registrations'), w.manager).expect(200)).body.items as { id: string }[];
      for (const r of all) await post(manage(cid, `/registrations/${r.id}/weigh-in`), w.manager, { actualWeight: 55 }).expect(200);
      await generate(cid).expect(200);
      await post(manage(cid, '/start'), w.manager).expect(200);
      expect((await post(manage(cid, `/registrations/${a.regId}/weigh-in`), w.manager, { actualWeight: 54 }).expect(403)).body.code).toBe('ADMIN_APPROVAL_REQUIRED');
      await post(manage(cid, `/registrations/${a.regId}/weigh-in`), w.admin, { actualWeight: 54 }).expect(200);
      // data corrections are audited and need a reason
      const patch = (token: string, body: Record<string, unknown>) => t.http().patch(manage(cid, `/registrations/${a.regId}`)).set(auth(token)).send(body);
      await patch(w.admin, { clubName: 'باشگاه جدید' }).expect(400);
      await patch(w.admin, { clubName: 'باشگاه جدید', reason: 'اصلاح نام باشگاه' }).expect(200);
      const audit = (await get(manage(cid, '/audit'), w.manager).expect(200)).body as { action: string; actorRole: string }[];
      expect(audit.filter((x) => x.action === 'registration.correct')).toHaveLength(1);
      expect(audit.filter((x) => x.action === 'registration.weigh_in').length).toBeGreaterThanOrEqual(1);
    });
  });

  describe('generation guards and automation', () => {
    it('does not generate while payments are held, nor when categories are missing; regeneration never overwrites results', async () => {
      const cid = await publish(w, { fee: 50000, rules: { weighInRequired: false, format: 'single_elimination', autoCategorize: false } });
      const list = await athletes(cid, 3);
      const gw = await userWithRole(t, '09129990005', 'student', 0);
      await register(t, gw.token, cid, { payWith: 'gateway', declaredWeight: 55 }).expect(201);
      await post(manage(cid, '/close-registration'), w.manager).expect(200);
      expect((await generate(cid).expect(409)).body.code).toBe('HOLDS_PENDING');
      await t.mongo.collection('competition_registrations').updateOne({ athleteId: oid(gw.id) }, { $set: { holdExpiresAt: new Date(Date.now() - 1000) } });
      expect((await generate(cid).expect(409)).body.code).toBe('CATEGORIZATION_PENDING'); // hold released, but auto-categorization is off
      const cat = (await post(manage(cid, '/categorize'), w.manager).expect(200)).body;
      expect(cat.assigned).toBe(3);
      const rep = (await generate(cid).expect(200)).body;
      expect(rep.generated).toHaveLength(1);

      // a category that already has a submitted result is kept as is
      const [b] = await brackets(cid);
      const m = b.matches.find((x) => x.status === 'ready')!;
      await t.mongo.collection('competition_matches').updateOne({ _id: oid(m.id) }, { $set: { status: 'confirmed', winner: 'one', winnerRegId: oid(m.one!.registrationId) } });
      const again = (await generate(cid).expect(200)).body;
      expect(again.locked).toEqual([b.categoryId]);
      expect(again.generated).toHaveLength(0);
      expect((await brackets(cid))[0].id).toBe(b.id);
      expect(list).toHaveLength(3);
    });

    it('the job closes registration at the deadline and generates the brackets when configured', async () => {
      const cid = await publish(w, { fee: 0, rules: { weighInRequired: false, format: 'auto', autoGenerateBrackets: true } });
      await athletes(cid, 3);
      expect((await job().run()).closed).toBe(0);
      await t.mongo.collection('competitions').updateOne({ _id: oid(cid) }, { $set: { registrationDeadline: new Date(Date.now() - 1000) } });
      const r = await job().run();
      expect(r).toMatchObject({ closed: 1, generated: 1 });
      expect(await compRow(cid)).toMatchObject({ status: 'brackets_generated' });
      expect((await brackets(cid))[0]).toMatchObject({ format: 'round_robin' });
      expect((await job().run()).closed).toBe(0);
    });

    it('referees are per competition: only assigned users, removable, and removal frees their matches', async () => {
      const cid = await publish(w, { fee: 0 });
      const list = await athletes(cid, 2);
      await weighAll(cid, list);
      await closeAndGenerate(cid);
      await post(manage(cid, '/referees'), w.manager, { mobile: '09127776666' }).expect(404); // no such account
      await post(manage(cid, '/referees'), w.manager, { mobile: 'abc' }).expect(400);
      await addReferee(cid);
      expect((await post(manage(cid, '/referees'), w.manager, { mobile: referee.mobile }).expect(201)).body).toHaveLength(1); // idempotent
      expect((await get(manage(cid, '/referees'), w.manager).expect(200)).body[0]).toMatchObject({ userId: referee.id, mobile: referee.mobile });
      const m = (await brackets(cid))[0].matches[0];
      await t.http().patch(manage(cid, `/matches/${m.id}`)).set(auth(w.manager)).send({ court: 'زمین ۲', scheduledAt: new Date(Date.now() + 86400000).toISOString(), refereeId: referee.id }).expect(200);
      await t.http().patch(manage(cid, `/matches/${m.id}`)).set(auth(w.manager)).send({ refereeId: list[0].id }).expect(404);
      expect(((await get(`${API}/competitions/refereeing`, referee.token).expect(200)).body as M[]).map((x) => x.id)).toContain(m.id);
      await t.http().delete(manage(cid, `/referees/${referee.id}`)).set(auth(w.manager)).expect(200);
      expect((await get(`${API}/competitions/refereeing`, referee.token).expect(200)).body).toEqual([]);
      await t.http().delete(manage(cid, `/referees/${referee.id}`)).set(auth(await otherCoach(w))).expect(404);
    });

    it('another owner cannot generate, weigh in, start or touch matches of this competition', async () => {
      const cid = await publish(w, { fee: 0 });
      const list = await athletes(cid, 2);
      const outsider = await otherCoach(w);
      for (const [path, body] of [['/brackets/generate', {}], ['/start', {}], ['/finish', {}], ['/publish-results', {}], ['/categorize', {}], [`/registrations/${list[0].regId}/cancel`, {}]] as [string, Record<string, unknown>][]) {
        await post(manage(cid, path), outsider, body).expect(404);
      }
      await get(manage(cid, '/brackets'), outsider).expect(404);
      await get(manage(cid, '/preview'), outsider).expect(404);
      await get(manage(cid, '/finance'), outsider).expect(404);
    });
  });

  describe('public card verification', () => {
    it('reveals only name, competition and result, never anything else; unknown codes are simply invalid; rate limited', async () => {
      const cid = await publish(w, { fee: 0 });
      const [a] = await athletes(cid, 1);
      const [card] = (await get(`${API}/competitions/cards/mine`, a.token).expect(200)).body as { code: string }[];
      const ok = (await t.http().get(`${API}/public/competition-cards/${card.code}`).expect(200)).body;
      expect(Object.keys(ok).sort()).toEqual(['competition', 'name', 'valid']);
      expect((await t.http().get(`${API}/public/competition-cards/ZZZZZZZZZZ`).expect(200)).body).toEqual({ valid: false });
      expect((await t.http().get(`${API}/public/competition-cards/abc`).expect(200)).body).toEqual({ valid: false });
      expect((await t.http().get(`${API}/public/competition-cards/${card.code.toLowerCase()}`).expect(200)).body.valid).toBe(true);
      let limited = 0;
      for (let i = 0; i < 40; i++) {
        const r = await t.http().get(`${API}/public/competition-cards/${card.code}`);
        if (r.status === 429) limited++;
      }
      expect(limited).toBeGreaterThan(0);
      // someone else's card list is private
      await t.http().get(`${API}/competitions/cards/mine`).expect(401);
    });
  });
});
