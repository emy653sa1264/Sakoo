import { vi } from 'vitest';
import { createTestApp, TestApp } from './test-app.js';
import { adminLogin, auth, newUser } from './helpers.js';
import { PAYMENT_GATEWAY, type PaymentGateway } from '../src/payments/gateway.js';

describe('payments (wallet top-up through the mock Zibal gateway)', () => {
  let t: TestApp;
  let user: string;
  beforeAll(async () => { t = await createTestApp(); });
  afterAll(async () => { await t.close(); });
  beforeEach(async () => {
    await t.reset();
    user = await newUser(t, '09120000201');
  });
  afterEach(() => vi.restoreAllMocks());

  const topup = async (amount: number, token = user) =>
    (await t.http().post('/api/v1/wallet/topup').set(auth(token)).send({ amount }).expect(201)).body as { paymentId: string; redirectUrl: string };
  const trackIdOf = (redirectUrl: string) => redirectUrl.split('/').pop()!;
  /** Simulates the user paying (or cancelling) on the gateway page; returns the callback path the gateway redirects to. */
  const payOnGateway = async (trackId: string, success: boolean) => {
    const res = await t.http().post(`/api/v1/payments/mock-gateway/${trackId}`).send({ success }).expect(303);
    return new URL(res.headers.location, 'http://x').pathname + new URL(res.headers.location, 'http://x').search;
  };
  const balance = async (token = user) => (await t.http().get('/api/v1/wallet').set(auth(token)).expect(200)).body.balance;

  it('happy path: request → gateway page → pay → callback credits the wallet and redirects to the result page', async () => {
    const { paymentId, redirectUrl } = await topup(100_000);
    expect(redirectUrl).toMatch(/^\/api\/v1\/payments\/mock-gateway\/.+/);
    const page = await t.http().get(redirectUrl).expect(200);
    expect(page.text).toContain('۱٬۰۰۰٬۰۰۰ ریال');
    const callback = await payOnGateway(trackIdOf(redirectUrl), true);
    expect(callback).toMatch(/^\/api\/v1\/payments\/zibal\/callback\?/);
    const res = await t.http().get(callback).expect(302);
    expect(res.headers.location).toBe(`http://localhost:5173/payments/result?paymentId=${paymentId}&status=paid&purpose=wallet_topup`);
    expect(await balance()).toBe(100_000);
    const p = await t.http().get(`/api/v1/payments/${paymentId}`).set(auth(user)).expect(200);
    expect(p.body).toMatchObject({ id: paymentId, status: 'paid', amount: 100_000, purpose: 'wallet_topup' });
    expect(p.body.refNumber).toBeTruthy();
    const h = await t.http().get('/api/v1/wallet/transactions').set(auth(user)).expect(200);
    expect(h.body.items[0]).toMatchObject({ kind: 'topup', amount: 100_000, ref: { type: 'payment', id: paymentId } });
  });

  it('double callback (sequential and parallel) credits exactly once', async () => {
    const { redirectUrl } = await topup(50_000);
    const callback = await payOnGateway(trackIdOf(redirectUrl), true);
    await t.http().get(callback).expect(302);
    await t.http().get(callback).expect(302);
    await Promise.all(Array.from({ length: 6 }, () => t.http().get(callback).expect(302)));
    expect(await balance()).toBe(50_000);
    expect(await t.mongo.collection('wallet_entries').countDocuments({})).toBe(1);
  });

  it('parallel first callbacks race safely', async () => {
    const { redirectUrl } = await topup(70_000);
    const callback = await payOnGateway(trackIdOf(redirectUrl), true);
    const results = await Promise.all(Array.from({ length: 8 }, () => t.http().get(callback)));
    expect(results.every((r) => r.status === 302 && r.headers.location.includes('status=paid'))).toBe(true);
    expect(await balance()).toBe(70_000);
  });

  it('cancelled payment fails and credits nothing; a later callback stays failed', async () => {
    const { paymentId, redirectUrl } = await topup(50_000);
    const callback = await payOnGateway(trackIdOf(redirectUrl), false);
    const res = await t.http().get(callback).expect(302);
    expect(res.headers.location).toContain('status=failed');
    await t.http().get(callback).expect(302);
    expect(await balance()).toBe(0);
    expect((await t.http().get(`/api/v1/payments/${paymentId}`).set(auth(user)).expect(200)).body.status).toBe('failed');
  });

  it('a forged success=1 callback without paying is verified server-side and credits nothing', async () => {
    const { redirectUrl } = await topup(50_000);
    const trackId = trackIdOf(redirectUrl);
    const res = await t.http().get(`/api/v1/payments/zibal/callback?trackId=${trackId}&success=1&status=2`).expect(302);
    // Not paid and the gateway still waits for the payer (review p18): never shown as paid, nothing credited.
    expect(res.headers.location).toContain('status=pending');
    expect(await balance()).toBe(0);
  });

  it('an amount mismatch from the gateway is treated as failed', async () => {
    const { redirectUrl } = await topup(50_000);
    const trackId = trackIdOf(redirectUrl);
    await payOnGateway(trackId, true);
    vi.spyOn(t.app.get<PaymentGateway>(PAYMENT_GATEWAY), 'verify').mockResolvedValueOnce({ paid: true, amount: 5_000, refNumber: 'X' });
    const res = await t.http().get(`/api/v1/payments/zibal/callback?trackId=${trackId}`).expect(302);
    expect(res.headers.location).toContain('status=failed');
    expect(await balance()).toBe(0);
  });

  it('a gateway outage during verify leaves the payment pending so a retry can still credit it', async () => {
    const { paymentId, redirectUrl } = await topup(50_000);
    const callback = await payOnGateway(trackIdOf(redirectUrl), true);
    vi.spyOn(t.app.get<PaymentGateway>(PAYMENT_GATEWAY), 'verify').mockRejectedValueOnce(new Error('timeout'));
    const first = await t.http().get(callback).expect(302);
    expect(first.headers.location).toContain('status=pending');
    expect((await t.http().get(`/api/v1/payments/${paymentId}`).set(auth(user)).expect(200)).body.status).toBe('pending');
    await t.http().get(callback).expect(302);
    expect(await balance()).toBe(50_000);
  });

  it('unknown trackId → 404', async () => {
    await t.http().get('/api/v1/payments/zibal/callback?trackId=nope').expect(404);
    await t.http().post('/api/v1/payments/mock-gateway/nope').send({ success: true }).expect(404);
  });

  it('validates the top-up amount and requires sign-in', async () => {
    await t.http().post('/api/v1/wallet/topup').send({ amount: 50_000 }).expect(401);
    for (const amount of [5_000, 60_000_000, 10_000.5, 'abc', -1]) {
      const r = await t.http().post('/api/v1/wallet/topup').set(auth(user)).send({ amount }).expect(400);
      expect(r.body.code).toBe('VALIDATION_ERROR');
    }
    await t.http().post('/api/v1/wallet/topup').set(auth(user)).send({ amount: '۲۰۰۰۰' }).expect(201);
  });

  it('a payment is visible to its owner and super admin only; owners can list their payments', async () => {
    const { paymentId } = await topup(20_000);
    const other = await newUser(t, '09120000202');
    await t.http().get(`/api/v1/payments/${paymentId}`).set(auth(other)).expect(404);
    await t.http().get(`/api/v1/payments/${paymentId}`).expect(401);
    await t.http().get('/api/v1/payments/not-an-id').set(auth(user)).expect(404);
    const admin = (await adminLogin(t)).token;
    await t.http().get(`/api/v1/payments/${paymentId}`).set(auth(admin)).expect(200);
    const mine = await t.http().get('/api/v1/payments').set(auth(user)).expect(200);
    expect(mine.body.items.map((p: { id: string }) => p.id)).toEqual([paymentId]);
    expect((await t.http().get('/api/v1/payments').set(auth(other)).expect(200)).body.items).toEqual([]);
  });

  it('review p18: a callback for a payment the user has not finished leaves it pending (no early fail by trackId)', async () => {
    const { paymentId, redirectUrl } = await topup(50_000);
    await t.http().get(`/api/v1/payments/zibal/callback?trackId=${trackIdOf(redirectUrl)}`).expect(302);
    expect((await t.http().get(`/api/v1/payments/${paymentId}`).set(auth(user)).expect(200)).body.status).toBe('pending');
    // The user then pays: the real callback still verifies and credits.
    await t.http().get(await payOnGateway(trackIdOf(redirectUrl), true)).expect(302);
    expect(await balance()).toBe(50_000);
  });

  it('review p18: the expiry job re-verifies first, so money confirmed at the gateway is never expired', async () => {
    const { paymentId, redirectUrl } = await topup(70_000);
    await payOnGateway(trackIdOf(redirectUrl), true); // paid at the gateway, but our callback never ran
    await t.mongo.collection('payments').updateMany({}, { $set: { createdAt: new Date(Date.now() - 31 * 60_000) } });
    const { ExpiryJob } = await import('../src/shop/expiry.job.js');
    await t.app.get(ExpiryJob).run();
    expect((await t.http().get(`/api/v1/payments/${paymentId}`).set(auth(user)).expect(200)).body.status).toBe('paid');
    expect(await balance()).toBe(70_000);
  });

  it('review p18: the expiry job leaves a payment pending when the gateway cannot be reached', async () => {
    const { paymentId } = await topup(30_000);
    await t.mongo.collection('payments').updateMany({}, { $set: { createdAt: new Date(Date.now() - 31 * 60_000) } });
    vi.spyOn(t.app.get<PaymentGateway>(PAYMENT_GATEWAY), 'verify').mockRejectedValue(new Error('timeout'));
    const { ExpiryJob } = await import('../src/shop/expiry.job.js');
    await t.app.get(ExpiryJob).run();
    expect((await t.http().get(`/api/v1/payments/${paymentId}`).set(auth(user)).expect(200)).body.status).toBe('pending');
  });
});
