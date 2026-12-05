import { Types } from 'mongoose';
import { createTestApp, TestApp } from './test-app.js';
import { adminLogin } from './helpers.js';
import { auth, makeCoach, makeStudent } from './training-helpers.js';
import { tehranDate } from '../src/training/tehran.js';

describe('leagues', () => {
  let t: TestApp;
  beforeAll(async () => { t = await createTestApp(); });
  afterAll(async () => { await t.close(); });
  beforeEach(async () => { await t.reset(); });

  it('a stage is completed by real attendance plus the student\'s coach, and the next one needs new activity', async () => {
    const admin = (await adminLogin(t)).token;
    const coach = await makeCoach(t, '09121900001', '4218');
    const other = await makeCoach(t, '09121900002', '5218', 'مهدی', 'کریمی');
    const sara = await makeStudent(t, '09121900011', coach.id);
    const attend = { kind: 'attendance', title: 'حضور', target: 1 };
    const league = (await t.http().post('/api/v1/admin/leagues').set(auth(admin))
      .send({ title: 'لیگ آذر', stages: [{ title: 'اول', missions: [attend, { kind: 'coach', title: 'ارزیابی', target: 1 }] }, { title: 'دوم', missions: [attend] }] }).expect(201)).body;
    await t.http().post(`/api/v1/leagues/${league.id}/join`).set(auth(coach.token)).expect(403);
    await t.http().post(`/api/v1/leagues/${league.id}/join`).set(auth(sara.token)).expect(200);
    await t.mongo.collection('class_sessions').insertOne({ classId: new Types.ObjectId(), date: tehranDate(), recordedAt: new Date(), attendance: [{ studentId: new Types.ObjectId(sara.id), status: 'present' }] });

    const waiting = (await t.http().get('/api/v1/coach/leagues').set(auth(coach.token)).expect(200)).body.items;
    expect(waiting).toHaveLength(1);
    const body = { entryId: waiting[0].entryId, stage: 0, mission: 1 };
    await t.http().post('/api/v1/coach/leagues/approve').set(auth(other.token)).send(body).expect(409);
    await t.http().post('/api/v1/coach/leagues/approve').set(auth(coach.token)).send(body).expect(200);

    const mine = (await t.http().get('/api/v1/leagues').set(auth(sara.token)).expect(200)).body.items[0];
    expect(mine.me).toMatchObject({ points: 100, stagesDone: 1, rank: 1 });
    expect(mine.me.progress[1]).toMatchObject({ done: false, locked: false });
    expect(mine.ranking[0]).toMatchObject({ points: 100, me: true });

    await t.http().patch(`/api/v1/admin/leagues/${league.id}`).set(auth(admin)).send({ active: false }).expect(200);
    await t.http().post(`/api/v1/leagues/${league.id}/join`).set(auth(sara.token)).expect(409);
  });
});
