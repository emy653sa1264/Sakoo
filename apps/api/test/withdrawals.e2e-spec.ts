import { Types } from 'mongoose';
import { createTestApp, TestApp } from './test-app.js';
import { adminLogin, auth, createUser, login } from './helpers.js';
import { WalletService } from '../src/wallet/wallet.service.js';

const SHEBA = 'IR062960000000100324200001';

/** Gives a user an approved role directly in the DB (these tests do not exercise registration). */
async function grantRole(t: TestApp, userId: Types.ObjectId, role: string) {
  await t.mongo.collection('users').updateOne({ _id: userId }, { $push: { roles: { role, status: 'approved' } } as never });
}

describe('wallet: withdrawals, tuition, super admin views', () => {
  let t: TestApp;
  let wallet: WalletService;
  let admin: string;
  let userId: Types.ObjectId;
  let user: string;
  beforeAll(async () => {
    t = await createTestApp();
    wallet = t.app.get(WalletService);
  });
  afterAll(async () => { await t.close(); });
  beforeEach(async () => {
    await t.reset();
    admin = (await adminLogin(t)).token;
    userId = (await createUser(t, '09120000301'))._id;
    user = (await login(t, '09120000301')).token;
  });

  const fund = (id: Types.ObjectId, amount: number, key = `fund:${id}:${amount}`) =>
    wallet.credit(id, amount, { kind: 'adjustment', description: 'شارژ آزمایشی', idempotencyKey: key });
  const balance = async (token: string) => (await t.http().get('/api/v1/wallet').set(auth(token)).expect(200)).body.balance;
  const requestWithdrawal = (amount: number, sheba = SHEBA, token = user) =>
    t.http().post('/api/v1/wallet/withdrawals').set(auth(token)).send({ amount, sheba, accountHolder: 'علی رضایی' });

  describe('withdrawal requests', () => {
    it('holds the amount immediately and lists the request', async () => {
      await fund(userId, 300_000);
      const res = await requestWithdrawal(200_000).expect(201);
      expect(res.body).toMatchObject({ amount: 200_000, sheba: SHEBA, status: 'pending', accountHolder: 'علی رضایی' });
      expect(await balance(user)).toBe(100_000);
      const list = await t.http().get('/api/v1/wallet/withdrawals').set(auth(user)).expect(200);
      expect(list.body.items).toHaveLength(1);
      const tx = await t.http().get('/api/v1/wallet/transactions').set(auth(user)).expect(200);
      expect(tx.body.items[0]).toMatchObject({ kind: 'withdrawal', amount: -200_000, ref: { type: 'withdrawal', id: res.body.id } });
    });

    it('validates sheba checksum, minimum amount and balance', async () => {
      await fund(userId, 100_000);
      expect((await requestWithdrawal(60_000, 'IR062960000000100324200002').expect(400)).body.code).toBe('VALIDATION_ERROR');
      expect((await requestWithdrawal(60_000, 'IR06296000000010032420000').expect(400)).body.code).toBe('VALIDATION_ERROR');
      expect((await requestWithdrawal(10_000).expect(400)).body.code).toBe('VALIDATION_ERROR');
      expect((await requestWithdrawal(150_000).expect(402)).body.code).toBe('INSUFFICIENT_BALANCE');
      expect(await t.mongo.collection('withdrawals').countDocuments({})).toBe(0);
      await requestWithdrawal(60_000, 'ir06 2960 0000 0010 0324 2000 01').expect(201);
    });

    it('parallel withdrawal requests can never overdraw', async () => {
      await fund(userId, 200_000);
      const results = await Promise.all(Array.from({ length: 6 }, () => requestWithdrawal(60_000)));
      expect(results.filter((r) => r.status === 201)).toHaveLength(3);
      expect(results.filter((r) => r.status === 402)).toHaveLength(3);
      expect(await balance(user)).toBe(20_000);
      expect(await t.mongo.collection('withdrawals').countDocuments({})).toBe(3);
    });

    it('requires sign-in', async () => {
      await t.http().post('/api/v1/wallet/withdrawals').send({ amount: 60_000, sheba: SHEBA }).expect(401);
      await t.http().get('/api/v1/wallet/withdrawals').expect(401);
    });
  });

  describe('super admin decisions', () => {
    const W = '/api/v1/admin/withdrawals';
    let id: string;
    beforeEach(async () => {
      await fund(userId, 300_000);
      id = (await requestWithdrawal(200_000).expect(201)).body.id;
    });

    it('lists pending withdrawals with the requester', async () => {
      const res = await t.http().get(`${W}?status=pending`).set(auth(admin)).expect(200);
      expect(res.body.total).toBe(1);
      expect(res.body.items[0]).toMatchObject({ id, status: 'pending', user: { mobile: '09120000301' } });
    });

    it('approve finalizes the payout without touching the balance again', async () => {
      const res = await t.http().post(`${W}/${id}/approve`).set(auth(admin)).send({ bankRef: 'PAYA-1234' }).expect(200);
      expect(res.body).toMatchObject({ status: 'approved', bankRef: 'PAYA-1234' });
      expect(await balance(user)).toBe(100_000);
      expect((await t.http().post(`${W}/${id}/reject`).set(auth(admin)).send({ reason: 'شماره شبا با نام صاحب حساب مطابقت ندارد.' }).expect(409)).body.code).toBe('WITHDRAWAL_DECIDED');
    });

    it('reject requires a reason and refunds the held amount exactly once', async () => {
      await t.http().post(`${W}/${id}/reject`).set(auth(admin)).send({ reason: 'کوتاه' }).expect(400);
      const reason = 'شماره شبا با نام صاحب حساب مطابقت ندارد.';
      const res = await t.http().post(`${W}/${id}/reject`).set(auth(admin)).send({ reason }).expect(200);
      expect(res.body).toMatchObject({ status: 'rejected', adminNote: reason });
      await t.http().post(`${W}/${id}/reject`).set(auth(admin)).send({ reason }).expect(200);
      expect(await balance(user)).toBe(300_000);
      const tx = await t.http().get('/api/v1/wallet/transactions').set(auth(user)).expect(200);
      expect(tx.body.items.filter((e: { kind: string }) => e.kind === 'withdrawal_refund')).toHaveLength(1);
      await t.http().post(`${W}/${id}/approve`).set(auth(admin)).expect(409);
    });

    it('concurrent approve and reject: exactly one wins and money is consistent', async () => {
      const [a, b] = await Promise.all([
        t.http().post(`${W}/${id}/approve`).set(auth(admin)).send({}),
        t.http().post(`${W}/${id}/reject`).set(auth(admin)).send({ reason: 'شماره شبا با نام صاحب حساب مطابقت ندارد.' }),
      ]);
      expect([a.status, b.status].sort()).toEqual([200, 409]);
      expect(await balance(user)).toBe(a.status === 200 ? 100_000 : 300_000);
    });

    it('non-admins cannot decide or list; unknown id → 404', async () => {
      await t.http().get(W).set(auth(user)).expect(403);
      await t.http().post(`${W}/${id}/approve`).set(auth(user)).expect(403);
      await t.http().post(`${W}/${new Types.ObjectId()}/approve`).set(auth(admin)).expect(404);
      await t.http().post(`${W}/nope/approve`).set(auth(admin)).expect(404);
    });
  });

  describe('admin wallet views', () => {
    it('lists wallets with users and balances, searchable', async () => {
      const other = await createUser(t, '09120000302');
      await t.mongo.collection('users').updateOne({ _id: other._id }, { $set: { firstName: 'سارا', lastName: 'محمدی' } });
      await fund(userId, 10_000);
      await fund(other._id, 90_000);
      const res = await t.http().get('/api/v1/admin/wallets').set(auth(admin)).expect(200);
      expect(res.body.items.map((w: { balance: number }) => w.balance)).toEqual([90_000, 10_000]);
      expect(res.body.items[0]).toMatchObject({ userId: String(other._id), mobile: '09120000302', name: 'سارا محمدی' });
      expect(res.body.totalBalance).toBe(100_000);
      const q = await t.http().get('/api/v1/admin/wallets').query({ q: 'محمدي' }).set(auth(admin)).expect(200);
      expect(q.body.items).toHaveLength(1);
      const byMobile = await t.http().get('/api/v1/admin/wallets').query({ q: '۰۹۱۲۰۰۰۰۳۰۱' }).set(auth(admin)).expect(200);
      expect(byMobile.body.items.map((w: { mobile: string }) => w.mobile)).toEqual(['09120000301']);
    });

    it("shows one user's ledger and the global ledger filtered by kind", async () => {
      await fund(userId, 10_000);
      await wallet.debit(userId, 4_000, { kind: 'shop_order', description: 'خرید', idempotencyKey: 'x' });
      const one = await t.http().get(`/api/v1/admin/wallets/${userId}/transactions`).set(auth(admin)).expect(200);
      expect(one.body).toMatchObject({ balance: 6_000, total: 2 });
      const all = await t.http().get('/api/v1/admin/wallet-transactions').query({ kind: 'shop_order' }).set(auth(admin)).expect(200);
      expect(all.body.items).toHaveLength(1);
      expect(all.body.items[0]).toMatchObject({ userId: String(userId), amount: -4_000, kind: 'shop_order' });
      await t.http().get(`/api/v1/admin/wallets/nope/transactions`).set(auth(admin)).expect(404);
    });

    it('is super admin only', async () => {
      await t.http().get('/api/v1/admin/wallets').set(auth(user)).expect(403);
      await t.http().get('/api/v1/admin/wallet-transactions').set(auth(user)).expect(403);
      await t.http().get(`/api/v1/admin/wallets/${userId}/transactions`).set(auth(user)).expect(403);
      await t.http().get('/api/v1/admin/wallets').expect(401);
    });
  });

  describe('tuition payment from wallet', () => {
    let coachId: Types.ObjectId;
    beforeEach(async () => {
      coachId = (await createUser(t, '09120000303'))._id;
      await grantRole(t, coachId, 'coach');
      await grantRole(t, userId, 'student');
      await fund(userId, 500_000);
    });
    const pay = (body: Record<string, unknown>, key?: string, token = user) => {
      const r = t.http().post('/api/v1/wallet/tuition').set(auth(token));
      if (key) r.set('Idempotency-Key', key);
      return r.send(body);
    };

    it('moves tuition from the student to the coach wallet', async () => {
      const res = await pay({ payeeId: String(coachId), amount: 490_000, description: 'شهریه آبان' }).expect(201);
      expect(res.body).toMatchObject({ balance: 10_000, entry: { kind: 'tuition_payment', amount: -490_000 } });
      const coach = (await login(t, '09120000303')).token;
      expect(await balance(coach)).toBe(490_000);
      const tx = await t.http().get('/api/v1/wallet/transactions').set(auth(coach)).expect(200);
      expect(tx.body.items[0]).toMatchObject({ kind: 'tuition_income', amount: 490_000 });
    });

    it('the same Idempotency-Key pays once', async () => {
      await Promise.all([1, 2, 3].map(() => pay({ payeeId: String(coachId), amount: 100_000 }, 'inv-42')));
      expect(await balance(user)).toBe(400_000);
    });

    it('insufficient balance → 402 and the coach gets nothing', async () => {
      expect((await pay({ payeeId: String(coachId), amount: 600_000 }).expect(402)).body.code).toBe('INSUFFICIENT_BALANCE');
      expect(await t.app.get(WalletService).balance(coachId)).toBe(0);
    });

    it('payee must be an approved coach or club manager; payer must be a student or parent', async () => {
      const plain = await createUser(t, '09120000304');
      expect((await pay({ payeeId: String(plain._id), amount: 1_000 }).expect(400)).body.code).toBe('INVALID_PAYEE');
      expect((await pay({ payeeId: 'nope', amount: 1_000 }).expect(400)).body.code).toBe('INVALID_PAYEE');
      const club = await createUser(t, '09120000305');
      await grantRole(t, club._id, 'club_manager');
      await pay({ payeeId: String(club._id), amount: 1_000 }).expect(201);
      const stranger = (await login(t, '09120000304')).token;
      await pay({ payeeId: String(coachId), amount: 1_000 }, undefined, stranger).expect(403);
      await t.http().post('/api/v1/wallet/tuition').send({ payeeId: String(coachId), amount: 1_000 }).expect(401);
    });
  });
});
