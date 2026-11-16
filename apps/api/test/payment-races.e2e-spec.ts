import { vi } from 'vitest';
import { Types } from 'mongoose';
import { createTestApp, TestApp } from './test-app.js';
import { adminLogin, auth, newUser } from './helpers.js';
import { createProClub, payOnMockGateway } from './club-helpers.js';
import { makeCoach, makeStudent, classBody } from './training-helpers.js';
import { ExpiryJob } from '../src/shop/expiry.job.js';
import { PaymentsService } from '../src/payments/payments.service.js';
import { PAYMENT_GATEWAY } from '../src/payments/gateway.js';

const M = '/api/v1/professional-clubs/180/membership';
const JOIN = { disciplineId: 'taekwondo', firstName: 'سارا', lastName: 'محمدی' };
const ago = (min: number) => new Date(Date.now() - min * 60_000);

describe('pending-payment races, reconciliation, club slug, refund kind', () => {
  let t: TestApp;
  beforeAll(async () => { t = await createTestApp(); });
  afterAll(async () => { await t.close(); });

  const ageAllPayments = (min: number) => t.mongo.collection('payments').updateMany({}, { $set: { createdAt: ago(min) } });
  const balance = async (token: string) => (await t.http().get('/api/v1/wallet').set(auth(token)).expect(200)).body.balance;
  const ledger = async (token: string) => (await t.http().get('/api/v1/wallet/transactions').set(auth(token)).expect(200)).body.items;

  describe('club fee', () => {
    let admin: string;
    let user: string;
    let clubId: string;
    beforeEach(async () => {
      await t.reset();
      admin = (await adminLogin(t)).token;
      clubId = (await createProClub(t, admin)).id;
      user = await newUser(t, '09121811111');
      await t.http().post(M).set(auth(user)).send(JOIN).expect(201);
    });

    it('the club_fee payment carries the club slug; the callback sends it to the result page', async () => {
      const pay = (await t.http().post(`${M}/payment`).set(auth(user)).expect(201)).body;
      const p = (await t.http().get(`/api/v1/payments/${pay.paymentId}`).set(auth(user)).expect(200)).body;
      expect(p).toMatchObject({ purpose: 'club_fee', clubSlug: '180' });
      const res = await t.http().get(await payOnMockGateway(t, pay.trackId)).expect(302);
      const loc = new URL(res.headers.location);
      expect(loc.pathname).toBe('/payments/result');
      expect(loc.searchParams.get('club')).toBe('180');
      expect(loc.searchParams.get('purpose')).toBe('club_fee');
    });

    it('an expired payment puts the membership back to registered so the member can pay again', async () => {
      const first = (await t.http().post(`${M}/payment`).set(auth(user)).expect(201)).body;
      await ageAllPayments(31);
      const r = await t.app.get(ExpiryJob).run();
      expect(r.paymentsExpired).toBe(1);
      const m = (await t.http().get(M).set(auth(user)).expect(200)).body;
      expect(m.status).toBe('registered');
      expect(m.payment).toBeUndefined();
      expect(m.history.at(-1)).toMatchObject({ status: 'registered' });

      const second = (await t.http().post(`${M}/payment`).set(auth(user)).expect(201)).body;
      expect(second.trackId).not.toBe(first.trackId);
      await t.http().get(await payOnMockGateway(t, second.trackId)).expect(302);
      expect((await t.http().get(M).set(auth(user)).expect(200)).body.status).toBe('video_pending');
    });

    it('a late paid callback for the expired payment still advances a membership that has not started a new one', async () => {
      const first = (await t.http().post(`${M}/payment`).set(auth(user)).expect(201)).body;
      await ageAllPayments(31);
      await t.app.get(ExpiryJob).run();
      await t.http().get(await payOnMockGateway(t, first.trackId)).expect(302);
      const m = (await t.http().get(M).set(auth(user)).expect(200)).body;
      expect(m.status).toBe('video_pending');
      expect(m.payment).toMatchObject({ trackId: first.trackId, status: 'paid', amount: 490000 });
      expect(await balance(user)).toBe(0);
    });

    it('a late paid callback after a newer attempt refunds to the wallet as kind refund', async () => {
      const first = (await t.http().post(`${M}/payment`).set(auth(user)).expect(201)).body;
      await ageAllPayments(31);
      await t.app.get(ExpiryJob).run();
      const second = (await t.http().post(`${M}/payment`).set(auth(user)).expect(201)).body;
      await t.http().get(await payOnMockGateway(t, first.trackId)).expect(302);
      const m = (await t.http().get(M).set(auth(user)).expect(200)).body;
      expect(m).toMatchObject({ status: 'payment_pending', payment: { trackId: second.trackId, status: 'pending' } });
      expect(await balance(user)).toBe(490000);
      expect((await ledger(user))[0]).toMatchObject({ kind: 'refund', amount: 490000 });
    });

    it('expiry does not touch a membership that already moved to a newer attempt', async () => {
      await t.http().post(`${M}/payment`).set(auth(user)).expect(201);
      await ageAllPayments(31);
      const second = (await t.http().post(`${M}/payment`).set(auth(user)).expect(201)).body;
      await t.app.get(ExpiryJob).run();
      const m = (await t.http().get(M).set(auth(user)).expect(200)).body;
      expect(m).toMatchObject({ status: 'payment_pending', payment: { trackId: second.trackId, status: 'pending' } });
    });

    it('a fee change while a payment is pending: the amount actually paid is honoured', async () => {
      const pay = (await t.http().post(`${M}/payment`).set(auth(user)).expect(201)).body;
      await t.http().patch(`/api/v1/admin/professional-clubs/${clubId}`).set(auth(admin)).send({ fee: 590000 }).expect(200);
      const res = await t.http().get(await payOnMockGateway(t, pay.trackId)).expect(302);
      expect(res.headers.location).toContain('status=paid');
      const m = (await t.http().get(M).set(auth(user)).expect(200)).body;
      expect(m).toMatchObject({ status: 'video_pending', payment: { amount: 490000, status: 'paid' } });
      expect(await balance(user)).toBe(0);
    });
  });

  describe('tuition', () => {
    let coach: { id: string; token: string };
    let sara: { id: string; token: string };
    let classId: string;
    const FEE = 1_800_000;
    beforeEach(async () => {
      await t.reset();
      coach = await makeCoach(t, '09121810001', '4218');
      sara = await makeStudent(t, '09121810011', coach.id);
      classId = (await t.http().post('/api/v1/coach/classes').set(auth(coach.token)).send(classBody({ feeToman: FEE })).expect(201)).body.id;
      await t.http().post(`/api/v1/coach/classes/${classId}/students`).set(auth(coach.token)).send({ studentIds: [sara.id] }).expect(200);
    });
    const pay = () => t.http().post('/api/v1/tuition/pay').set(auth(sara.token)).send({ classId, payWith: 'gateway' });
    const currentRow = async () =>
      ((await t.http().get('/api/v1/tuition').set(auth(sara.token)).expect(200)).body as { classId: string; current: boolean }[]).find(
        (x) => x.classId === classId && x.current,
      ) as Record<string, unknown>;

    it('a fee change while a gateway payment is pending: the fee is recorded at the amount paid and the coach gets that', async () => {
      const r = (await pay().expect(201)).body;
      await t.http().patch(`/api/v1/coach/classes/${classId}`).set(auth(coach.token)).send({ feeToman: 2_000_000 }).expect(200);
      await t.http().get(await payOnMockGateway(t, r.redirectUrl.split('/').pop()!)).expect(302);
      expect(await currentRow()).toMatchObject({ status: 'paid', amount: FEE, method: 'gateway' });
      expect(await balance(coach.token)).toBe(FEE);
    });

    it('after a gateway payment expires the fee is still payable, and paying again works', async () => {
      const first = (await pay().expect(201)).body;
      await ageAllPayments(31);
      expect((await t.app.get(ExpiryJob).run()).paymentsExpired).toBe(1);
      expect(await currentRow()).toMatchObject({ status: 'unpaid' });
      const second = (await pay().expect(201)).body;
      expect(second.paymentId).not.toBe(first.paymentId);
      await t.http().get(await payOnMockGateway(t, second.redirectUrl.split('/').pop()!)).expect(302);
      expect(await currentRow()).toMatchObject({ status: 'paid' });
    });

    it('a second gateway payment for an already-paid fee is refunded as kind refund; period names use Persian digits', async () => {
      const a = (await pay().expect(201)).body;
      const b = (await pay().expect(201)).body;
      await t.http().get(await payOnMockGateway(t, a.redirectUrl.split('/').pop()!)).expect(302);
      await t.http().get(await payOnMockGateway(t, b.redirectUrl.split('/').pop()!)).expect(302);
      expect(await balance(sara.token)).toBe(FEE);
      const [entry] = await ledger(sara.token);
      expect(entry).toMatchObject({ kind: 'refund', amount: FEE });
      expect(entry.description).toMatch(/[۰-۹]{4}/);
      expect(entry.description).not.toMatch(/[0-9]/);
      expect((await currentRow()).periodName).toMatch(/^[^0-9]+ [۰-۹]{4}$/);
    });
  });

  describe('reconciliation', () => {
    let user: string;
    beforeEach(async () => {
      await t.reset();
      user = await newUser(t, '09121812222');
    });

    it('a callback whose payment expires while the gateway is verifying still records the money (review p5)', async () => {
      const top = (await t.http().post('/api/v1/wallet/topup').set(auth(user)).send({ amount: 70_000 }).expect(201)).body;
      const gateway = t.app.get<{ verify: (trackId: string) => Promise<unknown> }>(PAYMENT_GATEWAY);
      const realVerify = gateway.verify.bind(gateway);
      const spy = vi.spyOn(gateway, 'verify').mockImplementation(async (trackId: string) => {
        const result = await realVerify(trackId);
        // The expiry job's write lands between the callback's read (pending) and its conditional write. (The job
        // itself now re-verifies first; this simulates a run whose own verify still saw the payer as unpaid.)
        await t.mongo.collection('payments').updateMany({ status: 'pending' }, { $set: { status: 'expired' } });
        return result;
      });
      try {
        await t.http().get(await payOnMockGateway(t, top.redirectUrl.split('/').pop()!)).expect(302);
      } finally {
        spy.mockRestore();
      }
      const p = (await t.http().get(`/api/v1/payments/${top.paymentId}`).set(auth(user)).expect(200)).body;
      expect(p.status).toBe('paid');
      expect(await balance(user)).toBe(70_000);
    });

    it('re-runs the handler of a paid payment whose fulfilment did not complete, exactly once', async () => {
      const top = (await t.http().post('/api/v1/wallet/topup').set(auth(user)).send({ amount: 100_000 }).expect(201)).body;
      const _id = new Types.ObjectId(top.paymentId);
      // Money confirmed, handler crashed before finishing: paid but not fulfilled.
      await t.mongo.collection('payments').updateOne({ _id }, { $set: { status: 'paid', paidAt: ago(10), refNumber: 'R1' } });
      expect(await balance(user)).toBe(0);

      const svc = t.app.get(PaymentsService);
      expect(await svc.reconcile(ago(5))).toBe(1);
      expect(await balance(user)).toBe(100_000);
      expect((await t.mongo.collection('payments').findOne({ _id }))!.fulfilledAt).toBeInstanceOf(Date);
      expect(await svc.reconcile(ago(5))).toBe(0);
      // Even if fulfilledAt were lost again, the handler is idempotent.
      await t.mongo.collection('payments').updateOne({ _id }, { $unset: { fulfilledAt: 1 } });
      await Promise.all([svc.reconcile(ago(5)), svc.reconcile(ago(5))]);
      expect(await balance(user)).toBe(100_000);
    });

    it('leaves fresh paid payments to their callback, and runs from the expiry job', async () => {
      const top = (await t.http().post('/api/v1/wallet/topup').set(auth(user)).send({ amount: 50_000 }).expect(201)).body;
      const _id = new Types.ObjectId(top.paymentId);
      await t.mongo.collection('payments').updateOne({ _id }, { $set: { status: 'paid', paidAt: new Date() } });
      expect((await t.app.get(ExpiryJob).run()).paymentsReconciled).toBe(0);
      await t.mongo.collection('payments').updateOne({ _id }, { $set: { paidAt: ago(10) } });
      expect((await t.app.get(ExpiryJob).run()).paymentsReconciled).toBe(1);
      expect(await balance(user)).toBe(50_000);
    });
  });
});
