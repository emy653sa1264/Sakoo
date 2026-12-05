import { adminLogin } from './helpers.js';
import { createTestApp, TestApp } from './test-app.js';
import { makeCoach, makeStudent, makeParent, classBody, auth, eventually } from './training-helpers.js';
import { payOnMockGateway } from './club-helpers.js';
import { WalletService } from '../src/wallet/wallet.service.js';
import { Types } from 'mongoose';

type U = { id: string; token: string };

describe('tuition (class fee → coach wallet)', () => {
  let t: TestApp;
  let coach: U;
  let sara: U;
  let amir: U;
  let classId: string;
  const FEE = 1_800_000;
  beforeAll(async () => { t = await createTestApp(); });
  afterAll(async () => { await t.close(); });
  beforeEach(async () => {
    await t.reset();
    coach = await makeCoach(t, '09121300001', '4218');
    sara = await makeStudent(t, '09121300011', coach.id);
    amir = await makeStudent(t, '09121300012', coach.id, 'امیرعلی', 'کاظمی');
    classId = (await t.http().post('/api/v1/coach/classes').set(auth(coach.token)).send(classBody({ feeToman: FEE })).expect(201)).body.id;
    await t.http().post(`/api/v1/coach/classes/${classId}/students`).set(auth(coach.token)).send({ studentIds: [sara.id] }).expect(200);
  });

  const fund = (userId: string, amount: number) =>
    t.app.get(WalletService).credit(userId, amount, { kind: 'adjustment', description: 'test', idempotencyKey: `fund:${userId}:${amount}:${Math.random()}` });
  const balance = async (token: string) => (await t.http().get('/api/v1/wallet').set(auth(token)).expect(200)).body.balance;
  const pay = (token: string, body: Record<string, unknown>) => t.http().post('/api/v1/tuition/pay').set(auth(token)).send(body);

  it('a student pays this month from the wallet; the coach is credited exactly once', async () => {
    await fund(sara.id, 5_000_000);
    const r = await pay(sara.token, { classId, payWith: 'wallet' }).expect(201);
    expect(r.body.tuition).toMatchObject({ classId, studentId: sara.id, amount: FEE, status: 'paid', method: 'wallet' });
    expect(r.body.tuition.period).toMatch(/^14\d\d-\d\d$/);
    expect(r.body.balance).toBe(3_200_000);
    expect(await balance(coach.token)).toBe(FEE);

    const again = await pay(sara.token, { classId, payWith: 'wallet' }).expect(200);
    expect(again.body).toMatchObject({ alreadyPaid: true, tuition: { status: 'paid' } });
    await Promise.all(Array.from({ length: 5 }, () => pay(sara.token, { classId, payWith: 'wallet' })));
    expect(await balance(sara.token)).toBe(3_200_000);
    expect(await balance(coach.token)).toBe(FEE);
    const h = (await t.http().get('/api/v1/wallet/transactions').set(auth(coach.token)).expect(200)).body;
    expect(h.items).toHaveLength(1);
    expect(h.items[0]).toMatchObject({ kind: 'tuition_income', amount: FEE });
    await eventually(async () => {
      const n = (await t.http().get('/api/v1/notifications').set(auth(coach.token)).expect(200)).body.items;
      expect(n.filter((x: { type: string }) => x.type === 'tuition_received')).toHaveLength(1);
      expect(n[0].body).toContain('سارا محمدی');
    });
  });

  it('the admin can take a cut: the payer pays the fee, the coach gets the configured percent, once', async () => {
    const admin = (await adminLogin(t)).token;
    await t.http().patch('/api/v1/admin/settings').set(auth(admin)).send({ revenue: { tuitionCoachPercent: 85 } }).expect(200);
    await fund(sara.id, 5_000_000);
    await pay(sara.token, { classId, payWith: 'wallet' }).expect(201);
    await pay(sara.token, { classId, payWith: 'wallet' }).expect(200);
    expect(await balance(sara.token)).toBe(5_000_000 - FEE);
    expect(await balance(coach.token)).toBe(1_530_000);
    await t.http().post(`/api/v1/coach/classes/${classId}/students`).set(auth(coach.token)).send({ studentIds: [amir.id] }).expect(200);
    const g = await pay(amir.token, { classId, payWith: 'gateway' }).expect(201);
    await t.http().get(await payOnMockGateway(t, g.body.redirectUrl.split('/').pop())).expect(302);
    expect(await balance(coach.token)).toBe(3_060_000);
    const a = (await t.http().get('/api/v1/coach/analytics').set(auth(coach.token)).expect(200)).body;
    expect(a.transactions[0]).toMatchObject({ gross: FEE, coach: 1_530_000, platform: 270_000 });
  });

  it('parallel first payments debit once', async () => {
    await fund(sara.id, 5_000_000);
    const rs = await Promise.all(Array.from({ length: 6 }, () => pay(sara.token, { classId, payWith: 'wallet' })));
    expect(rs.every((r) => r.status === 201 || r.status === 200)).toBe(true);
    expect(rs.filter((r) => r.status === 201)).toHaveLength(1);
    expect(await balance(sara.token)).toBe(5_000_000 - FEE);
    expect(await balance(coach.token)).toBe(FEE);
  });

  it('insufficient balance → 402 and the fee stays unpaid; paying later works', async () => {
    const r = await pay(sara.token, { classId, payWith: 'wallet' }).expect(402);
    expect(r.body.code).toBe('INSUFFICIENT_BALANCE');
    const list = (await t.http().get('/api/v1/tuition').set(auth(sara.token)).expect(200)).body;
    const current = list.find((x: { classId: string; current: boolean }) => x.classId === classId && x.current);
    expect(current).toMatchObject({ status: 'unpaid', amount: FEE, classTitle: classBody().title });
    await fund(sara.id, FEE);
    await pay(sara.token, { classId, payWith: 'wallet' }).expect(201);
    const after = (await t.http().get('/api/v1/tuition').set(auth(sara.token)).expect(200)).body;
    expect(after.find((x: { classId: string; current: boolean }) => x.classId === classId && x.current).status).toBe('paid');
  });

  it('a linked parent pays by gateway; the callback credits the coach', async () => {
    const parent = await makeParent(t, '09121300021');
    await t.mongo.collection('parent_links').insertOne({ parentId: new Types.ObjectId(parent.id), studentId: new Types.ObjectId(sara.id), createdAt: new Date() });
    const r = await pay(parent.token, { classId, studentId: sara.id, payWith: 'gateway' }).expect(201);
    expect(r.body.redirectUrl).toMatch(/^\/api\/v1\/payments\/mock-gateway\//);
    expect(r.body.tuition.status).toBe('pending');
    const trackId = r.body.redirectUrl.split('/').pop();
    const res = await t.http().get(await payOnMockGateway(t, trackId)).expect(302);
    expect(res.headers.location).toContain('purpose=tuition');
    expect(res.headers.location).toContain('status=paid');
    expect(await balance(coach.token)).toBe(FEE);
    const list = (await t.http().get(`/api/v1/tuition?studentId=${sara.id}`).set(auth(parent.token)).expect(200)).body;
    expect(list.find((x: { current: boolean }) => x.current)).toMatchObject({ status: 'paid', method: 'gateway' });
    // repeated callback: no double credit
    await t.http().get(`/api/v1/payments/zibal/callback?trackId=${trackId}`).expect(302);
    expect(await balance(coach.token)).toBe(FEE);
  });

  it('gateway money arriving after the fee was paid by wallet goes back to the payer wallet', async () => {
    const g = await pay(sara.token, { classId, payWith: 'gateway' }).expect(201);
    await fund(sara.id, FEE);
    await pay(sara.token, { classId, payWith: 'wallet' }).expect(201);
    await t.http().get(await payOnMockGateway(t, g.body.redirectUrl.split('/').pop())).expect(302);
    expect(await balance(coach.token)).toBe(FEE);
    expect(await balance(sara.token)).toBe(FEE);
  });

  it('access control: unlinked parent, student not in class, coach role, bad period', async () => {
    const parent = await makeParent(t, '09121300022');
    const a = await pay(parent.token, { classId, studentId: sara.id, payWith: 'wallet' }).expect(404);
    expect(a.body.code).toBe('CHILD_NOT_FOUND');
    const b = await pay(amir.token, { classId, payWith: 'wallet' }).expect(404);
    expect(b.body.code).toBe('CLASS_NOT_FOUND');
    await pay(coach.token, { classId, payWith: 'wallet' }).expect(403);
    await pay(sara.token, { classId, payWith: 'wallet', period: '1405-13' }).expect(400);
    await t.http().get(`/api/v1/tuition?studentId=${sara.id}`).set(auth(parent.token)).expect(404);
  });
});
