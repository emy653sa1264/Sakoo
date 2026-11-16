import { Types } from 'mongoose';
import { createTestApp, TestApp } from './test-app.js';
import { adminLogin, auth, createUser, login } from './helpers.js';
import { payOnMockGateway } from './club-helpers.js';
import { ExpiryJob } from '../src/shop/expiry.job.js';

const SHIPPING = {
  fullName: 'سارا محمدی',
  mobile: '09121700001',
  provinceId: 'fars',
  cityId: 'fars-shiraz',
  address: 'شیراز، خیابان زند، پلاک ۴',
  postalCode: '7134567890',
};

describe('expiry job: stale gateway orders and pending payments', () => {
  let t: TestApp;
  let admin: string;
  let user: string;
  let productId: string;
  beforeAll(async () => { t = await createTestApp(); });
  afterAll(async () => { await t.close(); });
  beforeEach(async () => {
    await t.reset();
    admin = (await adminLogin(t)).token;
    await createUser(t, '09121700001');
    user = (await login(t, '09121700001')).token;
    productId = (await t.http().post('/api/v1/admin/shop/products').set(auth(admin))
      .send({ title: 'دوبوک', slug: 'dobok', description: 'دوبوک نخی', price: 1_000_000, category: 'لباس', stock: 5 }).expect(201)).body.id;
  });

  const placeGatewayOrder = async (qty: number) =>
    (await t.http().post('/api/v1/shop/orders').set(auth(user)).send({ items: [{ productId, qty }], payWith: 'gateway', shipping: SHIPPING }).expect(201)).body as {
      order: { id: string; status: string };
      redirectUrl: string;
    };
  const age = async (minutes: number, orderId: string) => {
    const at = new Date(Date.now() - minutes * 60_000);
    await t.mongo.collection('orders').updateOne({ _id: new Types.ObjectId(orderId) }, { $set: { createdAt: at } });
    await t.mongo.collection('payments').updateMany({ refId: orderId }, { $set: { createdAt: at } });
  };
  const stock = async () => (await t.mongo.collection('products').findOne({ _id: new Types.ObjectId(productId) }))!.stock;
  const order = async (id: string) => (await t.http().get(`/api/v1/shop/orders/${id}`).set(auth(user)).expect(200)).body;
  const paymentOf = (orderId: string) => t.mongo.collection('payments').findOne({ refId: orderId });

  it('is not scheduled under NODE_ENV=test', () => {
    expect(t.app.get(ExpiryJob).isScheduled()).toBe(false);
  });

  it('cancels pending_payment orders older than 30 minutes, restocks once, and expires their payments', async () => {
    const old = await placeGatewayOrder(2);
    const fresh = await placeGatewayOrder(1);
    expect(await stock()).toBe(2);
    await age(31, old.order.id);
    await age(10, fresh.order.id);

    const r = await t.app.get(ExpiryJob).run();
    expect(r).toEqual({ ordersCancelled: 1, paymentsExpired: 1, paymentsReconciled: 0 });
    expect((await order(old.order.id)).status).toBe('cancelled');
    expect((await order(fresh.order.id)).status).toBe('pending_payment');
    expect(await stock()).toBe(4);
    expect((await paymentOf(old.order.id))!.status).toBe('expired');
    expect((await paymentOf(fresh.order.id))!.status).toBe('pending');

    expect(await t.app.get(ExpiryJob).run()).toEqual({ ordersCancelled: 0, paymentsExpired: 0, paymentsReconciled: 0 });
    expect(await stock()).toBe(4);
  });

  it('a late gateway payment for an expired order is still verified, and the money goes to the wallet', async () => {
    const old = await placeGatewayOrder(1);
    await age(45, old.order.id);
    await t.app.get(ExpiryJob).run();
    const trackId = old.redirectUrl.split('/').pop()!;
    const res = await t.http().get(await payOnMockGateway(t, trackId)).expect(302);
    expect(res.headers.location).toContain('status=paid');
    expect((await paymentOf(old.order.id))!.status).toBe('paid');
    expect((await order(old.order.id)).status).toBe('cancelled');
    expect((await t.http().get('/api/v1/wallet').set(auth(user)).expect(200)).body.balance).toBe(1_000_000);
  });

  it('expires stale wallet top-up payments too; a later callback for an unpaid one leaves it expired', async () => {
    const top = (await t.http().post('/api/v1/wallet/topup').set(auth(user)).send({ amount: 100_000 }).expect(201)).body;
    await t.mongo.collection('payments').updateOne({ _id: new Types.ObjectId(top.paymentId) }, { $set: { createdAt: new Date(Date.now() - 31 * 60_000) } });
    expect(await t.app.get(ExpiryJob).run()).toEqual({ ordersCancelled: 0, paymentsExpired: 1, paymentsReconciled: 0 });
    const p = (await t.http().get(`/api/v1/payments/${top.paymentId}`).set(auth(user)).expect(200)).body;
    expect(p.status).toBe('expired');
    const trackId = top.redirectUrl.split('/').pop()!;
    await t.http().get(`/api/v1/payments/zibal/callback?trackId=${trackId}`).expect(302);
    // The gateway still waits for the payer (not a final state), so the payment is not failed early (review p18).
    expect((await t.http().get(`/api/v1/payments/${top.paymentId}`).set(auth(user)).expect(200)).body.status).toBe('expired');
    expect((await t.http().get('/api/v1/wallet').set(auth(user)).expect(200)).body.balance).toBe(0);
  });
});
