import { createTestApp, TestApp } from './test-app.js';
import { auth, createUser, login } from './helpers.js';
import { WalletService } from '../src/wallet/wallet.service.js';

describe('wallet ledger', () => {
  let t: TestApp;
  let wallet: WalletService;
  beforeAll(async () => {
    t = await createTestApp();
    wallet = t.app.get(WalletService);
  });
  afterAll(async () => { await t.close(); });
  beforeEach(async () => { await t.reset(); });

  const kinds = { kind: 'adjustment' as const, description: 'آزمایش' };

  it('a new user has a zero balance and empty history', async () => {
    const u = await createUser(t, '09120000101');
    const { token } = await login(t, '09120000101');
    expect(await wallet.balance(u._id)).toBe(0);
    const res = await t.http().get('/api/v1/wallet').set(auth(token)).expect(200);
    expect(res.body).toEqual({ balance: 0, currency: 'IRT' });
    const h = await t.http().get('/api/v1/wallet/transactions').set(auth(token)).expect(200);
    expect(h.body).toMatchObject({ items: [], total: 0, page: 1 });
  });

  it('requires sign-in', async () => {
    await t.http().get('/api/v1/wallet').expect(401);
    await t.http().get('/api/v1/wallet/transactions').expect(401);
  });

  it('credits and debits append ledger entries with running balance', async () => {
    const u = await createUser(t, '09120000101');
    await wallet.credit(u._id, 100_000, { ...kinds, idempotencyKey: 'a' });
    await wallet.debit(u._id, 30_000, { ...kinds, idempotencyKey: 'b' });
    expect(await wallet.balance(u._id)).toBe(70_000);
    const { token } = await login(t, '09120000101');
    const h = await t.http().get('/api/v1/wallet/transactions').set(auth(token)).expect(200);
    expect(h.body.total).toBe(2);
    expect(h.body.items.map((e: { amount: number; balanceAfter: number }) => [e.amount, e.balanceAfter])).toEqual([
      [-30_000, 70_000],
      [100_000, 100_000],
    ]);
    expect((await t.http().get('/api/v1/wallet').set(auth(token)).expect(200)).body.balance).toBe(70_000);
  });

  it('refuses to overdraw with 402 INSUFFICIENT_BALANCE and writes nothing', async () => {
    const u = await createUser(t, '09120000101');
    await wallet.credit(u._id, 10_000, { ...kinds, idempotencyKey: 'a' });
    await expect(wallet.debit(u._id, 10_001, { ...kinds, idempotencyKey: 'b' })).rejects.toMatchObject({ code: 'INSUFFICIENT_BALANCE' });
    expect(await wallet.balance(u._id)).toBe(10_000);
    expect(await t.mongo.collection('wallet_entries').countDocuments({})).toBe(1);
  });

  it('rejects non-integer or zero amounts', async () => {
    const u = await createUser(t, '09120000101');
    await expect(wallet.credit(u._id, 10.5, { ...kinds, idempotencyKey: 'a' })).rejects.toMatchObject({ code: 'INVALID_AMOUNT' });
    await expect(wallet.credit(u._id, 0, { ...kinds, idempotencyKey: 'b' })).rejects.toMatchObject({ code: 'INVALID_AMOUNT' });
  });

  it('the same idempotency key applies once, even in parallel', async () => {
    const u = await createUser(t, '09120000101');
    const results = await Promise.all(Array.from({ length: 8 }, () => wallet.credit(u._id, 5_000, { ...kinds, idempotencyKey: 'same' })));
    expect(new Set(results.map((r) => r.id)).size).toBe(1);
    expect(await wallet.balance(u._id)).toBe(5_000);
  });

  it('reusing a key for a different amount is a 409', async () => {
    const u = await createUser(t, '09120000101');
    await wallet.credit(u._id, 5_000, { ...kinds, idempotencyKey: 'k' });
    await expect(wallet.credit(u._id, 6_000, { ...kinds, idempotencyKey: 'k' })).rejects.toMatchObject({ code: 'IDEMPOTENCY_CONFLICT' });
  });

  it('parallel debits can never overdraw: exactly floor(balance/amount) succeed', async () => {
    const u = await createUser(t, '09120000101');
    await wallet.credit(u._id, 50_000, { ...kinds, idempotencyKey: 'seed' });
    const results = await Promise.allSettled(
      Array.from({ length: 12 }, (_, i) => wallet.debit(u._id, 10_000, { ...kinds, idempotencyKey: `d${i}` })),
    );
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(5);
    expect(results.filter((r) => r.status === 'rejected').every((r) => (r as PromiseRejectedResult).reason.code === 'INSUFFICIENT_BALANCE')).toBe(true);
    expect(await wallet.balance(u._id)).toBe(0);
    const entries = await t.mongo.collection('wallet_entries').find({ userId: u._id }).sort({ seq: 1 }).toArray();
    expect(entries.map((e) => e.seq)).toEqual([1, 2, 3, 4, 5, 6]);
    expect(entries.every((e) => e.balanceAfter >= 0)).toBe(true);
    const cached = await t.mongo.collection('wallets').findOne({ userId: u._id });
    expect(cached).toMatchObject({ balance: 0, seq: 6 });
  });

  it('transfer moves money between wallets; replaying the key does nothing', async () => {
    const a = await createUser(t, '09120000101');
    const b = await createUser(t, '09120000102');
    await wallet.credit(a._id, 80_000, { ...kinds, idempotencyKey: 'seed' });
    const input = {
      fromUserId: a._id, toUserId: b._id, amount: 30_000, debitKind: 'tuition_payment' as const, creditKind: 'tuition_income' as const,
      description: 'شهریه', idempotencyKey: 'tuition:1',
    };
    await wallet.transfer(input);
    await wallet.transfer(input);
    expect(await wallet.balance(a._id)).toBe(50_000);
    expect(await wallet.balance(b._id)).toBe(30_000);
    await expect(wallet.transfer({ ...input, amount: 60_000, idempotencyKey: 'tuition:2' })).rejects.toMatchObject({ code: 'INSUFFICIENT_BALANCE' });
    expect(await wallet.balance(b._id)).toBe(30_000);
  });
});
