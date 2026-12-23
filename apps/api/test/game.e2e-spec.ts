import { Types } from 'mongoose';
import { createTestApp, TestApp } from './test-app.js';
import { adminLogin } from './helpers.js';
import { auth, eventually, makeCoach, makeParent, makeStudent } from './training-helpers.js';
import { linkChild } from './competition-helpers.js';
import { GameService } from '../src/game/game.module.js';
import { addDays, tehranDate, weekStart } from '../src/training/tehran.js';

const API = '/api/v1';

describe('gamification', () => {
  let t: TestApp;
  let admin: string;
  beforeAll(async () => { t = await createTestApp(); });
  afterAll(async () => { await t.close(); });
  beforeEach(async () => { await t.reset(); admin = (await adminLogin(t)).token; });

  const me = async (token: string) => (await t.http().get(`${API}/game/me`).set(auth(token)).expect(200)).body;
  const log = (token: string, body: unknown) => t.http().post(`${API}/game/log`).set(auth(token)).send(body as object);
  const mission = (g: { missions: { title: string }[] }, title: string) => g.missions.find((m) => m.title === title);

  it('steps can be corrected during the day and pay the daily mission once', async () => {
    const coach = await makeCoach(t, '09121900001', '4218');
    await log(coach.token, { kind: 'steps', value: 40_001 }).expect(400);
    let g = (await log(coach.token, { kind: 'steps', value: 3500 }).expect(200)).body;
    expect(g).toMatchObject({ points: 3, todaySteps: 3500, streak: 1, level: { level: 1 } });
    expect(mission(g, '۶۰۰۰ قدم امروز')).toMatchObject({ have: 3500, done: false });
    g = (await log(coach.token, { kind: 'steps', value: 7000 }).expect(200)).body;
    expect(g.points).toBe(17);
    g = (await log(coach.token, { kind: 'steps', value: 7000 }).expect(200)).body;
    expect(g.points).toBe(17);
  });

  it('attendance counts by itself, once, and is taken back when the coach corrects it', async () => {
    const coach = await makeCoach(t, '09121900001', '4218');
    const sara = await makeStudent(t, '09121900011', coach.id);
    const game = t.app.get(GameService);
    const e = { userId: sara.id, kind: 'attendance' as const, ref: 's1', day: tehranDate() };
    await Promise.all([game.onActivity(e), game.onActivity(e)]);
    expect((await me(sara.token)).points).toBe(20);
    await game.onActivity({ ...e, undo: true });
    expect((await me(sara.token)).points).toBe(0);
  });

  it('a week of activity completes the streak mission and gives a badge that earns no points itself', async () => {
    const coach = await makeCoach(t, '09121900001', '4218');
    const sara = await makeStudent(t, '09121900011', coach.id);
    const today = tehranDate();
    await t.mongo.collection('game_activity').insertMany(
      Array.from({ length: 7 }, (_, i) => ({ userId: new Types.ObjectId(sara.id), kind: 'checkin', ref: `c${i}`, day: addDays(today, -i), points: 10 })),
    );
    const g = await me(sara.token);
    expect(g.streak).toBe(7);
    await eventually(async () => expect(await t.mongo.collection('badges').findOne({ key: 'game:streak-7' })).toBeTruthy());
    expect(await t.mongo.collection('game_activity').countDocuments({ kind: 'badge' })).toBe(0);
    const inWeek = Array.from({ length: 7 }, (_, i) => addDays(today, -i)).filter((d) => d >= weekStart(today)).length;
    expect(mission(g, '۵ روز فعال در هفته')).toMatchObject({ have: Math.min(5, inWeek), done: inWeek >= 5 });
  });

  it('weight is for adults, pays for logging only, and never appears on the leaderboard', async () => {
    const coach = await makeCoach(t, '09121900001', '4218');
    const sara = await makeStudent(t, '09121900011', coach.id, 'سارا', 'محمدی', '2014-04-12');
    await log(sara.token, { kind: 'weight', value: 40 }).expect(403);
    expect((await me(sara.token)).missions.some((m: { metric: string }) => m.metric === 'weight')).toBe(false);
    await log(coach.token, { kind: 'weight', value: 82.5 }).expect(200);
    const g = (await log(coach.token, { kind: 'weight', value: 90 }).expect(200)).body;
    expect(g).toMatchObject({ points: 15, weights: [{ value: 90 }] });
    const board = (await t.http().get(`${API}/game/leaderboard`).set(auth(sara.token)).expect(200)).body;
    expect(board.rows).toEqual([{ name: 'علی ر', points: 15, me: false }]);
  });

  it('a family activity counts for the parent and the child once a day, and only for a linked child', async () => {
    const coach = await makeCoach(t, '09121900001', '4218');
    const sara = await makeStudent(t, '09121900011', coach.id);
    const parent = await makeParent(t, '09121900021');
    await log(parent.token, { kind: 'family', childId: sara.id }).expect(404);
    await linkChild(t, parent.id, sara.id);
    await log(parent.token, { kind: 'family', childId: sara.id }).expect(200);
    const g = (await log(parent.token, { kind: 'family', childId: sara.id }).expect(200)).body;
    expect(g.points).toBe(15);
    expect(g.children[0]).toMatchObject({ id: sara.id, doneToday: true });
    expect((await me(sara.token)).points).toBe(15);
  });

  it('teams rank by points per member and need three students', async () => {
    const coach = await makeCoach(t, '09121900001', '4218');
    const ids: { id: string; token: string }[] = [];
    for (const n of [1, 2]) ids.push(await makeStudent(t, `0912190001${n}`, coach.id));
    const game = t.app.get(GameService);
    await game.onActivity({ userId: ids[0]!.id, kind: 'badge', ref: 'x' });
    const teams = async () => (await t.http().get(`${API}/game/leaderboard?scope=teams`).set(auth(ids[0]!.token)).expect(200)).body;
    expect((await teams()).rows).toEqual([]);
    await makeStudent(t, '09121900013', coach.id);
    expect(await teams()).toEqual({ rows: [{ name: 'تیم علی رضایی', points: 17, me: true }], myRank: 1 });
  });

  it('the admin edits points and missions; others cannot', async () => {
    const coach = await makeCoach(t, '09121900001', '4218');
    await t.http().get(`${API}/admin/game`).set(auth(coach.token)).expect(403);
    const input = { title: 'راه برو', game: 'walk', metric: 'steps', target: 1000, period: 'day', points: 7, sponsorName: 'حامی', sponsorUrl: 'https://example.com' };
    await t.http().post(`${API}/admin/game/missions`).set(auth(admin)).send({ ...input, sponsorUrl: 'javascript:alert(1)' }).expect(400);
    const a = (await t.http().post(`${API}/admin/game/missions`).set(auth(admin)).send(input).expect(201)).body;
    expect(a.missions).toHaveLength(9);
    await t.http().patch(`${API}/admin/settings`).set(auth(admin)).send({ gamePoints: { steps: 2 } }).expect(200);
    const g = (await log(coach.token, { kind: 'steps', value: 1000 }).expect(200)).body;
    expect(g.points).toBe(9);
    const id = a.missions.find((m: { title: string }) => m.title === 'راه برو').id;
    const off = (await t.http().patch(`${API}/admin/game/missions/${id}`).set(auth(admin)).send({ active: false }).expect(200)).body;
    expect(off).toMatchObject({ stats: { players: 1, points: 9, missionsDone: 1 } });
    expect(mission(await me(coach.token), 'راه برو')).toBeUndefined();
  });
});
