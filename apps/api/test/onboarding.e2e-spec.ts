import { Types } from 'mongoose';
import { createTestApp, TestApp } from './test-app.js';
import { auth, createUser, login } from './helpers.js';

describe('onboarding checklist', () => {
  let t: TestApp;
  beforeAll(async () => { t = await createTestApp(); });
  afterAll(async () => { await t.close(); });
  beforeEach(async () => { await t.reset(); });

  it('ticks steps from real data, only for a role the user holds', async () => {
    await createUser(t, '09121950001');
    await t.mongo.collection('users').updateOne({ mobile: '09121950001' }, { $set: { roles: [{ role: 'coach', status: 'approved' }] } });
    const token = (await login(t, '09121950001')).token;
    const id = (await t.mongo.collection('users').findOne({ mobile: '09121950001' }))!._id as unknown as Types.ObjectId;
    const get = () => t.http().get('/api/v1/onboarding/coach').set(auth(token));
    expect((await get().expect(200)).body.steps.map((s: { done: boolean }) => s.done)).toEqual([false, false, false, false]);
    await t.mongo.collection('training_classes').insertOne({ coachId: id });
    expect((await get()).body.steps[0]).toMatchObject({ key: 'class', done: true });
    await t.http().get('/api/v1/onboarding/seller').set(auth(token)).expect(403);
    await t.http().get('/api/v1/onboarding/nope').set(auth(token)).expect(400);
    await t.http().get('/api/v1/onboarding/coach').expect(401);
  });
});
