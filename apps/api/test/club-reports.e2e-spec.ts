import { Types } from 'mongoose';
import { createTestApp, TestApp } from './test-app.js';
import { adminLogin, uploadFile, NID } from './helpers.js';
import { auth, classBody, eventually, makeCoach, makeParent, makeStudent, tehranDate } from './training-helpers.js';
import { fund, linkChild, oid } from './competition-helpers.js';
import { approvedUser, clubManagerInput, makeClub } from './space-helpers.js';

const API = '/api/v1';

describe('club manager and organization reports', () => {
  let t: TestApp;
  let manager: string;
  let org: string;
  let coach: { id: string; token: string };
  let outsider: { id: string; token: string };
  let sara: { id: string; token: string };
  let parent: { id: string; token: string };
  const get = async (token: string, path: string) => (await t.http().get(`${API}${path}`).set(auth(token)).expect(200)).body;

  beforeAll(async () => {
    t = await createTestApp();
    await t.reset();
    const admin = (await adminLogin(t)).token;
    manager = (await approvedUser(t, admin, '09121000001', clubManagerInput(t))).token;
    org = (await approvedUser(t, admin, '09121000004', async (tk) => ({
      role: 'legal_entity', firstName: 'مریم', lastName: 'شریفی', nationalId: NID[3], termsAccepted: true, photoFileId: await uploadFile(t, tk, 'photo'),
      organizationName: 'هیئت تکواندو', position: 'رئیس هیئت', appointmentFileId: await uploadFile(t, tk, 'document'), provinceId: 'fars', cityId: 'fars-shiraz',
    }))).token;
    await makeClub(t, manager);
    coach = await makeCoach(t, '09121900001', '4218');
    outsider = await makeCoach(t, '09121900002', '7356', 'مریم', 'کاظمی');
    sara = await makeStudent(t, '09121900011', coach.id);
    const other = await makeStudent(t, '09121900012', outsider.id, 'نیما', 'احمدی');
    parent = await makeParent(t, '09121900021');
    await linkChild(t, parent.id, sara.id);
    await t.mongo.collection('sportclubs').updateOne({}, { $set: { coachIds: [oid(coach.id)] } });

    for (const [c, s] of [[coach, sara], [outsider, other]] as const) {
      const cls = (await t.http().post(`${API}/coach/classes`).set(auth(c.token)).send(classBody()).expect(201)).body;
      await t.mongo.collection('training_classes').updateOne({ _id: oid(cls.id) }, { $set: { studentIds: [oid(s.id)] } });
      const session = { classId: oid(cls.id), coachId: oid(c.id), start: '16:00', end: '17:30', attendance: [{ studentId: oid(s.id), status: 'present' }, { studentId: new Types.ObjectId(), status: 'absent' }], recordedAt: new Date(), date: tehranDate() };
      await t.mongo.collection('class_sessions').insertOne(session);
      await t.mongo.collection('skill_progress').insertOne({ studentId: oid(s.id), coachId: oid(c.id), key: 'kick', value: 60, updatedAt: new Date() });
    }
  });
  afterAll(async () => { await t.close(); });

  it('shows only what the club\'s own coaches recorded', async () => {
    expect(await get(manager, '/club/classes')).toEqual([expect.objectContaining({ disciplineName: 'تکواندو', students: 1, capacity: 20, coachName: 'علی رضایی' })]);
    expect(await get(manager, '/club/programs')).toEqual([]);
    const a = await get(manager, '/club/attendance');
    expect(a.total).toEqual({ sessions: 1, present: 1, late: 0, absent: 1, rate: 50 });
    expect(a.rows).toHaveLength(1);
    expect(await get(manager, '/club/progress')).toEqual([expect.objectContaining({ studentId: sara.id, name: 'سارا محمدی', skills: 1, average: 60 })]);
    expect(await get(manager, '/club/registrations')).toEqual([expect.objectContaining({ name: 'سارا محمدی', coachName: 'علی رضایی' })]);
  });

  it('finance is the manager\'s own wallet; top-ups and adjustments are not income', async () => {
    const m = await t.mongo.collection('users').findOne({ mobile: '09121000001' });
    await fund(t, String(m!._id), 500_000);
    const f = await get(manager, '/club/finance?months=3');
    expect(f).toMatchObject({ balance: 500_000, income: 0, expense: 0, kinds: [] });
    expect(f.months).toHaveLength(3);
    await t.http().get(`${API}/club/finance?months=2`).set(auth(manager)).expect(400);
  });

  it('an announcement reaches the club\'s coaches, students and their parents, five times a day at most', async () => {
    const send = (body: object, token = manager) => t.http().post(`${API}/club/announcements`).set(auth(token)).send(body);
    await send({ title: 'x', body: 'y', audience: 'all' }, coach.token).expect(403);
    const a = (await send({ title: 'تعطیلی', body: 'شنبه کلاس نداریم.', audience: 'all' }).expect(201)).body;
    expect(a.recipients).toBe(3);
    await eventually(async () => {
      const ids = (await t.mongo.collection('notifications').find({ type: 'club_announcement' }).toArray()).map((n) => String(n.userId)).sort();
      expect(ids).toEqual([coach.id, sara.id, parent.id].sort());
    });
    expect((await send({ title: 'مربیان', body: 'جلسه', audience: 'coaches' }).expect(201)).body.recipients).toBe(1);
    for (let i = 0; i < 3; i++) await send({ title: 'مربیان', body: 'جلسه', audience: 'coaches' }).expect(201);
    await send({ title: 'مربیان', body: 'جلسه', audience: 'coaches' }).expect(429);
    expect(await get(manager, '/club/announcements')).toHaveLength(5);
  });

  it('the organization gets totals of its province without any student name or user id', async () => {
    expect(await get(org, '/org/profile')).toMatchObject({ organizationName: 'هیئت تکواندو', position: 'رئیس هیئت', provinceName: 'فارس' });
    expect(await get(org, '/org/coaches')).toEqual([{ name: 'علی رضایی', coachCode: '4218', disciplines: expect.any(Array), clubs: ['باشگاه آرین'], students: 1 }]);
    const r = await get(org, '/org/report');
    expect(r.clubs).toEqual([expect.objectContaining({ name: 'باشگاه آرین', coaches: 1, students: 1, classes: 1, programs: 0, attendanceRate: 50, averageProgress: 60 })]);
    expect(r.disciplines).toEqual([{ name: 'تکواندو', classes: 1, capacity: 20, students: 1, programs: 0 }]);
    expect(JSON.stringify(r)).not.toMatch(new RegExp(`سارا|${sara.id}`));
    await t.http().get(`${API}/org/report`).set(auth(manager)).expect(403);
    await t.http().get(`${API}/club/classes`).set(auth(org)).expect(403);
  });
});
