import { createTestApp, TestApp } from './test-app.js';
import { adminLogin, auth, createUser, login } from './helpers.js';
import { WalletService } from '../src/wallet/wallet.service.js';

describe('courses and coach income', () => {
  let t: TestApp;
  let admin: string;
  beforeAll(async () => { t = await createTestApp(); });
  afterAll(async () => { await t.close(); });
  beforeEach(async () => { await t.reset(); admin = (await adminLogin(t)).token; });

  const user = async (mobile: string, role: string) => {
    await createUser(t, mobile);
    await t.mongo.collection('users').updateOne({ mobile }, { $set: { roles: [{ role, status: 'approved' }] } });
    const token = (await login(t, mobile)).token;
    return { token, id: String((await t.mongo.collection('users').findOne({ mobile }))!._id) };
  };
  const body = { title: 'دورهٔ روپایی', price: 100_000, lessons: [{ title: 'درس اول', text: 'متن محرمانه' }] };
  const fund = (id: string) => t.app.get(WalletService).credit(id, 300_000, { kind: 'adjustment', description: 'x', idempotencyKey: 'seed' });
  const amounts = async (id: string) => (await t.app.get(WalletService).history(id, 1, 10)).items.map((e) => e.amount);

  it('a coach course needs approval, is charged once, pays 85% and hides content until bought', async () => {
    const coach = await user('09121900001', 'coach');
    const student = await user('09121900002', 'student');
    const c = await t.http().post('/api/v1/coach/courses').set(auth(coach.token)).send(body).expect(201);
    expect(c.body.status).toBe('pending');
    const url = `/api/v1/courses/${c.body.id}`;
    await t.http().get(url).set(auth(student.token)).expect(404);
    await t.http().patch(`/api/v1/admin/courses/${c.body.id}`).set(auth(coach.token)).send({ status: 'published' }).expect(403);
    await t.http().patch(`/api/v1/admin/courses/${c.body.id}`).set(auth(admin)).send({ status: 'published' }).expect(200);
    expect((await t.http().get(url).set(auth(student.token))).body.lessons[0].text).toBeUndefined();
    const lesson = c.body.lessons[0].id;
    await t.http().post(`${url}/lessons/${lesson}/done`).set(auth(student.token)).expect(409);
    await t.http().post(`${url}/buy`).set(auth(student.token)).send({ payWith: 'wallet' }).expect(402);
    await fund(student.id);
    await Promise.all([1, 2, 3].map(() => t.http().post(`${url}/buy`).set(auth(student.token)).send({ payWith: 'wallet' }).expect(200)));
    const done = await t.http().post(`${url}/lessons/${lesson}/done`).set(auth(student.token)).expect(200);
    expect(done.body.lessons[0]).toMatchObject({ text: 'متن محرمانه', done: true });
    expect((await amounts(student.id)).reduce((n, a) => n + a, 0)).toBe(200_000);
    const a = await t.http().get('/api/v1/coach/analytics?months=3').set(auth(coach.token)).expect(200);
    expect(a.body).toMatchObject({ total: 85_000, bySource: { courses: 85_000 }, courseBuyers: 1 });
    expect(a.body.months).toHaveLength(3);
    expect(a.body.transactions[0]).toMatchObject({ gross: 100_000, coach: 85_000, platform: 15_000 });
  });

  it('a platform course publishes at once and pays the teaching coach 5%', async () => {
    const coach = await user('09121900001', 'coach');
    const student = await user('09121900002', 'student');
    await t.http().post('/api/v1/admin/courses').set(auth(admin)).send(body).expect(400);
    const c = await t.http().post('/api/v1/admin/courses').set(auth(admin)).send({ ...body, teacherMobile: '09121900001' }).expect(201);
    expect(c.body).toMatchObject({ status: 'published', type: 'platform' });
    await t.http().put(`/api/v1/coach/courses/${c.body.id}`).set(auth(coach.token)).send(body).expect(403);
    await fund(student.id);
    await t.http().post(`/api/v1/courses/${c.body.id}/buy`).set(auth(student.token)).send({ payWith: 'wallet' }).expect(200);
    expect(await amounts(coach.id)).toEqual([5_000]);
  });
});
