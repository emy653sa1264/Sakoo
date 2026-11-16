import { vi } from 'vitest';
import { Types } from 'mongoose';
import { createTestApp, TestApp } from './test-app.js';
import { newUser, coachInput, adminLogin, auth, uploadFile } from './helpers.js';
import { UsersService } from '../src/users/users.service.js';

describe('final-review fixes', () => {
  let t: TestApp;
  let admin: string;
  let coach: string;
  beforeAll(async () => { t = await createTestApp(); });
  afterAll(async () => { await t.close(); });
  beforeEach(async () => {
    await t.reset();
    admin = (await adminLogin(t)).token;
    coach = await newUser(t, '09120000001');
  });
  afterEach(() => vi.restoreAllMocks());

  const A = '/api/v1/admin/registrations';
  const submitCoach = async () =>
    (await t.http().post('/api/v1/registrations').set(auth(coach)).send(await coachInput(t, coach)).expect(201)).body.id as string;

  it('concurrent approve and reject: exactly one wins, the other gets 409, state is consistent', async () => {
    const id = await submitCoach();
    const [a, b] = await Promise.all([
      t.http().post(`${A}/${id}/approve`).set(auth(admin)),
      t.http().post(`${A}/${id}/reject`).set(auth(admin)).send({ message: 'مدرک مربیگری معتبر نیست.' }),
    ]);
    expect([a.status, b.status].sort()).toEqual([200, 409]);
    const app = await t.mongo.collection('applications').findOne({ _id: new Types.ObjectId(id) });
    expect(app!.history).toHaveLength(2);
    const me = await t.http().get('/api/v1/auth/me').set(auth(coach)).expect(200);
    expect(me.body.roles[0].status).toBe(app!.status);
  });

  it('concurrent duplicate submits: one 201, the rest 409, one application stored', async () => {
    const body = await coachInput(t, coach);
    const results = await Promise.all([1, 2, 3].map(() => t.http().post('/api/v1/registrations').set(auth(coach)).send(body)));
    expect(results.map((r) => r.status).sort()).toEqual([201, 409, 409]);
    expect(await t.mongo.collection('applications').countDocuments({})).toBe(1);
  });

  it('approve: if the role write fails, the application stays pending', async () => {
    const id = await submitCoach();
    vi.spyOn(t.app.get(UsersService), 'addOrUpdateRole').mockRejectedValueOnce(new Error('boom'));
    await t.http().post(`${A}/${id}/approve`).set(auth(admin)).expect(500);
    const app = await t.mongo.collection('applications').findOne({ _id: new Types.ObjectId(id) });
    expect(app!.status).toBe('pending');
    await t.http().post(`${A}/${id}/approve`).set(auth(admin)).expect(200);
  });

  it('approved coach photo is viewable by other users (coach search); before approval it is not', async () => {
    const id = await submitCoach();
    const photo = (await t.mongo.collection('applications').findOne({ _id: new Types.ObjectId(id) }))!.data.photoFileId;
    const student = await newUser(t, '09120000003');
    await t.http().get(`/api/v1/files/${photo}`).set(auth(student)).expect(403);
    await t.http().post(`${A}/${id}/approve`).set(auth(admin)).expect(200);
    await t.http().get(`/api/v1/files/${photo}`).set(auth(student)).expect(200);
  });

  it('resubmit clears decidedAt and the review average never goes negative', async () => {
    const id = await submitCoach();
    await t.http()
      .post(`${A}/${id}/request-correction`)
      .set(auth(admin))
      .send({ message: 'تصویر گواهی مربیگری خوانا نیست.', items: [{ key: 'certificate' }] })
      .expect(200);
    await t.mongo.collection('applications').updateOne({ _id: new Types.ObjectId(id) }, { $set: { submittedAt: new Date(Date.now() - 3_600_000) } });
    const patched = await t.http()
      .patch(`/api/v1/registrations/${id}`)
      .set(auth(coach))
      .send({ certificateFileId: await uploadFile(t, coach, 'document') })
      .expect(200);
    expect(patched.body.decidedAt).toBeUndefined();
    const s = await t.http().get(`${A}/stats`).set(auth(admin)).expect(200);
    expect(s.body.avgReviewMinutes).toBeGreaterThanOrEqual(0);
  });
});
