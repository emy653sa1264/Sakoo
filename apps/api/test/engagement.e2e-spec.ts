import { createTestApp, TestApp } from './test-app.js';
import { adminLogin, auth, createUser, login } from './helpers.js';
import { WalletService } from '../src/wallet/wallet.service.js';
import { EarningsService } from '../src/earnings/earnings.service.js';
import { tehranDate } from '../src/training/tehran.js';
import { Types } from 'mongoose';

describe('revenue rules, challenges and coach ads', () => {
  let t: TestApp;
  let admin: string;
  beforeAll(async () => { t = await createTestApp(); });
  afterAll(async () => { await t.close(); });
  beforeEach(async () => { await t.reset(); admin = (await adminLogin(t)).token; });

  const user = async (mobile: string) => {
    await createUser(t, mobile);
    const token = (await login(t, mobile)).token;
    const id = String((await t.mongo.collection('users').findOne({ mobile }))!._id);
    return { token, id };
  };

  it('splits a competition fee by the admin rule, else by the platform commission', async () => {
    const earnings = t.app.get(EarningsService);
    const owner = new Types.ObjectId();
    expect(await earnings.quoteForOwner(owner, 999)).toMatchObject({ commissionAmount: 99, ownerEarning: 900 });
    await t.http().patch('/api/v1/admin/settings').set(auth(admin)).send({ revenue: { competitionCoachPercent: 15 } }).expect(200);
    expect(await earnings.quoteForOwner(owner, 999)).toMatchObject({ commissionPercent: 85, commissionAmount: 850, ownerEarning: 149 });
  });

  it('joins a challenge once (charged once), checks in once a day, and pays the coach the rule percent', async () => {
    const student = await user('09121800001');
    const coach = await user('09121800002');
    await t.mongo.collection('users').updateOne({ mobile: '09121800002' }, { $set: { roles: [{ role: 'coach', status: 'approved' }] } });
    await t.mongo.collection('users').updateOne({ mobile: '09121800001' }, { $set: { roles: [{ role: 'student', status: 'approved' }] } });
    await t.mongo.collection('coach_links').insertOne({ studentId: new Types.ObjectId(student.id), coachId: new Types.ObjectId(coach.id), status: 'active', createdAt: new Date(0) });
    await t.http().patch('/api/v1/admin/settings').set(auth(admin)).send({ revenue: { challengeCoachPercent: 10 } }).expect(200);
    const today = tehranDate();
    const c = await t.http().post('/api/v1/admin/challenges').set(auth(admin)).send({ title: 'چالش', fee: 10_000, startDate: today, endDate: today, target: 1 }).expect(201);
    const url = `/api/v1/challenges/${c.body.id}`;
    await t.http().post(`${url}/check-in`).set(auth(student.token)).expect(409);
    await t.http().post(`${url}/join`).set(auth(student.token)).expect(402); // empty wallet leaves no entry in the list
    expect((await t.http().get('/api/v1/challenges').set(auth(student.token))).body.items[0].entry).toBeUndefined();
    const wallet = t.app.get(WalletService);
    await wallet.credit(student.id, 30_000, { kind: 'adjustment', description: 'x', idempotencyKey: 'seed' });
    await Promise.all([1, 2, 3].map(() => t.http().post(`${url}/join`).set(auth(student.token)).expect(200)));
    await t.http().post(`${url}/check-in`).set(auth(student.token)).expect(200);
    const done = await t.http().post(`${url}/check-in`).set(auth(student.token)).expect(200);
    expect(done.body.entry).toEqual({ days: [today], completed: true });
    const sum = async (id: string) => (await wallet.history(id, 1, 20)).items.reduce((n, e) => n + e.amount, 0);
    expect(await sum(student.id)).toBe(20_000);
    expect(await sum(coach.id)).toBe(1_000);
  });

  it('shows a coach ad to their students until the admin blocks it', async () => {
    const student = await user('09121800001');
    const coach = await user('09121800002');
    await t.mongo.collection('users').updateOne({ mobile: '09121800002' }, { $set: { roles: [{ role: 'coach', status: 'approved' }] } });
    await t.mongo.collection('coach_links').insertOne({ studentId: new Types.ObjectId(student.id), coachId: new Types.ObjectId(coach.id), status: 'active' });
    const ad = { title: 'کلاس تابستان', body: '', linkUrl: '', active: true };
    await t.http().put('/api/v1/coach/ad').set(auth(student.token)).send(ad).expect(403);
    await t.http().put('/api/v1/coach/ad').set(auth(coach.token)).send({ ...ad, linkUrl: 'javascript:alert(1)' }).expect(400);
    const saved = await t.http().put('/api/v1/coach/ad').set(auth(coach.token)).send(ad).expect(200);
    const seen = () => t.http().get('/api/v1/ads/my-coaches').set(auth(student.token)).expect(200);
    expect((await seen()).body.items).toHaveLength(1);
    await t.http().patch(`/api/v1/admin/coach-ads/${saved.body.ad.id}`).set(auth(admin)).send({ blocked: true }).expect(200);
    expect((await seen()).body.items).toHaveLength(0);
  });
});
