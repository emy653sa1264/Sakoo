import { Types } from 'mongoose';
import { createTestApp, TestApp } from './test-app.js';
import { adminLogin, auth, createUser, login, uploadFile } from './helpers.js';
import { WalletService } from '../src/wallet/wallet.service.js';

const P = '/api/v1/admin/shop/products';
const SHIPPING = {
  fullName: 'سارا محمدی',
  mobile: '۰۹۱۲۰۰۰۰۴۰۱',
  provinceId: 'fars',
  cityId: 'fars-shiraz',
  address: 'شیراز، خیابان زند، کوچه ۱۲، پلاک ۴',
  postalCode: '7134567890',
};

describe('shop', () => {
  let t: TestApp;
  let admin: string;
  let user: string;
  let userId: Types.ObjectId;
  beforeAll(async () => { t = await createTestApp(); });
  afterAll(async () => { await t.close(); });
  beforeEach(async () => {
    await t.reset();
    admin = (await adminLogin(t)).token;
    userId = (await createUser(t, '09120000401'))._id;
    user = (await login(t, '09120000401')).token;
  });

  const product = (over: Record<string, unknown> = {}) => ({
    title: 'دوبوک تکواندو حرفه‌ای',
    slug: 'dobok-pro',
    description: 'دوبوک نخی مناسب مسابقه.',
    price: 1_250_000,
    category: 'لباس',
    stock: 5,
    ...over,
  });
  const createProduct = async (over: Record<string, unknown> = {}) =>
    (await t.http().post(P).set(auth(admin)).send(product(over)).expect(201)).body as { id: string; slug: string };
  const fund = (amount: number) =>
    t.app.get(WalletService).credit(userId, amount, { kind: 'adjustment', description: 'شارژ', idempotencyKey: `fund:${amount}:${Math.random()}` });
  const balance = () => t.app.get(WalletService).balance(userId);
  const stockOf = async (id: string) => (await t.mongo.collection('products').findOne({ _id: new Types.ObjectId(id) }))!.stock;
  const order = (items: { productId: string; qty: number }[], payWith: 'wallet' | 'gateway', token = user, extra: Record<string, unknown> = {}) =>
    t.http().post('/api/v1/shop/orders').set(auth(token)).send({ items, payWith, shipping: SHIPPING, ...extra });

  describe('admin product management', () => {
    it('creates, lists, updates and deletes products', async () => {
      const photo = await uploadFile(t, admin, 'photo');
      const p = await t.http().post(P).set(auth(admin)).send(product({ imageFileIds: [photo] })).expect(201);
      expect(p.body).toMatchObject({ title: 'دوبوک تکواندو حرفه‌ای', slug: 'dobok-pro', price: 1_250_000, stock: 5, active: true, imageFileIds: [photo] });
      const file = await t.mongo.collection('storedfiles').findOne({ _id: new Types.ObjectId(photo) });
      expect(file!.public).toBe(true);
      const upd = await t.http().patch(`${P}/${p.body.id}`).set(auth(admin)).send({ price: 1_100_000, active: false }).expect(200);
      expect(upd.body).toMatchObject({ price: 1_100_000, active: false });
      const list = await t.http().get(P).set(auth(admin)).expect(200);
      expect(list.body.items).toHaveLength(1);
      await t.http().delete(`${P}/${p.body.id}`).set(auth(admin)).expect(204);
      await t.http().delete(`${P}/${p.body.id}`).set(auth(admin)).expect(404);
    });

    it('rejects duplicate slugs and invalid input', async () => {
      await createProduct();
      expect((await t.http().post(P).set(auth(admin)).send(product()).expect(409)).body.code).toBe('SLUG_TAKEN');
      for (const bad of [{ price: 0 }, { price: 10.5 }, { stock: -1 }, { slug: 'bad slug' }, { title: '' }]) {
        expect((await t.http().post(P).set(auth(admin)).send(product({ slug: 'x-1', ...bad })).expect(400)).body.code).toBe('VALIDATION_ERROR');
      }
      const other = await createProduct({ slug: 'belt' });
      expect((await t.http().patch(`${P}/${other.id}`).set(auth(admin)).send({ slug: 'dobok-pro' }).expect(409)).body.code).toBe('SLUG_TAKEN');
    });

    it("rejects image ids the admin didn't upload", async () => {
      const foreign = await uploadFile(t, user, 'photo');
      expect((await t.http().post(P).set(auth(admin)).send(product({ imageFileIds: [foreign] })).expect(400)).body.code).toBe('FILE_NOT_OWNED');
    });

    it('is super admin only', async () => {
      await t.http().post(P).set(auth(user)).send(product()).expect(403);
      await t.http().get(P).set(auth(user)).expect(403);
      await t.http().get(P).expect(401);
      const p = await createProduct();
      await t.http().patch(`${P}/${p.id}`).set(auth(user)).send({ price: 1 }).expect(403);
      await t.http().delete(`${P}/${p.id}`).set(auth(user)).expect(403);
      await t.http().get('/api/v1/admin/shop/orders').set(auth(user)).expect(403);
    });
  });

  describe('public catalogue', () => {
    it('lists active products only, with search, category filter and categories', async () => {
      await createProduct();
      await createProduct({ slug: 'belt-black', title: 'کمربند مشکی', category: 'تجهیزات', price: 350_000 });
      await createProduct({ slug: 'hidden', title: 'محصول غیرفعال', active: false });
      const all = await t.http().get('/api/v1/shop/products').expect(200);
      expect(all.body.items.map((p: { slug: string }) => p.slug).sort()).toEqual(['belt-black', 'dobok-pro']);
      expect(all.body.categories.sort()).toEqual(['تجهیزات', 'لباس'].sort());
      expect(all.body.items[0]).not.toHaveProperty('active');
      const byCat = await t.http().get('/api/v1/shop/products').query({ category: 'تجهیزات' }).expect(200);
      expect(byCat.body.items.map((p: { slug: string }) => p.slug)).toEqual(['belt-black']);
      const byQ = await t.http().get('/api/v1/shop/products').query({ q: 'كمربند' }).expect(200);
      expect(byQ.body.items.map((p: { slug: string }) => p.slug)).toEqual(['belt-black']);
    });

    it('shows a product by slug; inactive or unknown → 404', async () => {
      await createProduct();
      await createProduct({ slug: 'hidden', active: false });
      const res = await t.http().get('/api/v1/shop/products/dobok-pro').expect(200);
      expect(res.body).toMatchObject({ slug: 'dobok-pro', price: 1_250_000, inStock: true });
      await t.http().get('/api/v1/shop/products/hidden').expect(404);
      await t.http().get('/api/v1/shop/products/nope').expect(404);
    });
  });

  describe('orders paid from the wallet', () => {
    it('computes the total server-side, reserves stock and debits the wallet', async () => {
      const a = await createProduct();
      const b = await createProduct({ slug: 'belt', title: 'کمربند', price: 350_000 });
      await fund(4_000_000);
      const res = await order([{ productId: a.id, qty: 1 }, { productId: b.id, qty: 2 }, { productId: a.id, qty: 1 }], 'wallet', user, { total: 1 }).expect(201);
      expect(res.body.order).toMatchObject({ status: 'paid', total: 3_200_000, payWith: 'wallet' });
      expect(res.body.order.items).toEqual([
        { productId: a.id, title: 'دوبوک تکواندو حرفه‌ای', price: 1_250_000, qty: 2, lineTotal: 2_500_000 },
        { productId: b.id, title: 'کمربند', price: 350_000, qty: 2, lineTotal: 700_000 },
      ]);
      expect(res.body.order.number).toMatch(/^\d+$/);
      expect(res.body.order.shipping.mobile).toBe('09120000401');
      expect(res.body.redirectUrl).toBeUndefined();
      expect(await balance()).toBe(800_000);
      expect(await stockOf(a.id)).toBe(3);
      const tx = await t.http().get('/api/v1/wallet/transactions').set(auth(user)).expect(200);
      expect(tx.body.items[0]).toMatchObject({ kind: 'shop_order', amount: -3_200_000, ref: { type: 'order', id: res.body.order.id } });
    });

    it('order numbering coexists with certificate serials in `counters` (unique `key` index)', async () => {
      // pro-clubs keeps a unique index on counters.key; a keyless counter doc would occupy the single null slot.
      await t.mongo.collection('counters').createIndex({ key: 1 }, { unique: true });
      await t.mongo.collection('counters').insertOne({ key: 'certificate:SK-180', seq: 426 } as never);
      const a = await createProduct();
      await fund(2_000_000);
      await order([{ productId: a.id, qty: 1 }], 'wallet').expect(201);
      const c = await t.mongo.collection('counters').findOne({ _id: 'shop_order' as never });
      expect(c).toMatchObject({ key: 'shop_order', seq: 1 });
    });

    it('insufficient balance → 402, order cancelled and stock released', async () => {
      const a = await createProduct();
      await fund(100_000);
      expect((await order([{ productId: a.id, qty: 2 }], 'wallet').expect(402)).body.code).toBe('INSUFFICIENT_BALANCE');
      expect(await stockOf(a.id)).toBe(5);
      expect(await balance()).toBe(100_000);
      expect((await t.mongo.collection('orders').findOne({}))!.status).toBe('cancelled');
    });

    it('out of stock → 409 and nothing reserved; inactive or unknown product → 400', async () => {
      const a = await createProduct({ stock: 1 });
      const b = await createProduct({ slug: 'belt', stock: 10 });
      await fund(10_000_000);
      expect((await order([{ productId: b.id, qty: 3 }, { productId: a.id, qty: 2 }], 'wallet').expect(409)).body.code).toBe('OUT_OF_STOCK');
      expect(await stockOf(b.id)).toBe(10);
      const hidden = await createProduct({ slug: 'hidden', active: false });
      expect((await order([{ productId: hidden.id, qty: 1 }], 'wallet').expect(400)).body.code).toBe('PRODUCT_UNAVAILABLE');
      expect((await order([{ productId: 'nope', qty: 1 }], 'wallet').expect(400)).body.code).toBe('PRODUCT_UNAVAILABLE');
      expect((await order([], 'wallet').expect(400)).body.code).toBe('VALIDATION_ERROR');
      expect((await order([{ productId: a.id, qty: 0 }], 'wallet').expect(400)).body.code).toBe('VALIDATION_ERROR');
    });

    it('parallel orders for the last unit: exactly one succeeds', async () => {
      const a = await createProduct({ stock: 1, price: 100_000 });
      await fund(1_000_000);
      const results = await Promise.all([1, 2, 3, 4].map(() => order([{ productId: a.id, qty: 1 }], 'wallet')));
      expect(results.map((r) => r.status).sort()).toEqual([201, 409, 409, 409]);
      expect(await stockOf(a.id)).toBe(0);
      expect(await balance()).toBe(900_000);
    });

    it('parallel wallet orders cannot overdraw the wallet', async () => {
      const a = await createProduct({ stock: 50, price: 100_000 });
      await fund(250_000);
      const results = await Promise.all(Array.from({ length: 5 }, () => order([{ productId: a.id, qty: 1 }], 'wallet')));
      expect(results.filter((r) => r.status === 201)).toHaveLength(2);
      expect(results.filter((r) => r.status === 402)).toHaveLength(3);
      expect(await balance()).toBe(50_000);
      expect(await stockOf(a.id)).toBe(48);
    });

    it('requires sign-in and a valid shipping address', async () => {
      const a = await createProduct();
      await t.http().post('/api/v1/shop/orders').send({ items: [{ productId: a.id, qty: 1 }], payWith: 'wallet', shipping: SHIPPING }).expect(401);
      const bad = await t.http().post('/api/v1/shop/orders').set(auth(user))
        .send({ items: [{ productId: a.id, qty: 1 }], payWith: 'wallet', shipping: { ...SHIPPING, postalCode: '123' } }).expect(400);
      expect(bad.body.code).toBe('VALIDATION_ERROR');
    });
  });

  describe('orders paid through the gateway', () => {
    const payAndCallback = async (redirectUrl: string, success = true) => {
      const trackId = redirectUrl.split('/').pop()!;
      const r = await t.http().post(`/api/v1/payments/mock-gateway/${trackId}`).send({ success }).expect(303);
      const u = new URL(r.headers.location, 'http://x');
      return t.http().get(u.pathname + u.search).expect(302);
    };

    it('pays the order on a verified callback without touching the wallet', async () => {
      const a = await createProduct();
      const res = await order([{ productId: a.id, qty: 1 }], 'gateway').expect(201);
      expect(res.body.order.status).toBe('pending_payment');
      const cb = await payAndCallback(res.body.redirectUrl);
      expect(cb.headers.location).toContain('purpose=shop_order');
      const o = await t.http().get(`/api/v1/shop/orders/${res.body.order.id}`).set(auth(user)).expect(200);
      expect(o.body).toMatchObject({ status: 'paid', paymentId: expect.any(String) });
      expect(await t.mongo.collection('wallet_entries').countDocuments({})).toBe(0);
      await payAndCallback(res.body.redirectUrl);
      expect((await t.http().get(`/api/v1/shop/orders/${res.body.order.id}`).set(auth(user)).expect(200)).body.status).toBe('paid');
    });

    it('a cancelled gateway payment leaves the order pending; it can then be paid from the wallet', async () => {
      const a = await createProduct();
      const res = await order([{ productId: a.id, qty: 1 }], 'gateway').expect(201);
      await payAndCallback(res.body.redirectUrl, false);
      const id = res.body.order.id;
      expect((await t.http().get(`/api/v1/shop/orders/${id}`).set(auth(user)).expect(200)).body.status).toBe('pending_payment');
      expect((await t.http().post(`/api/v1/shop/orders/${id}/pay`).set(auth(user)).send({ payWith: 'wallet' }).expect(402)).body.code).toBe('INSUFFICIENT_BALANCE');
      await fund(1_250_000);
      const paid = await t.http().post(`/api/v1/shop/orders/${id}/pay`).set(auth(user)).send({ payWith: 'wallet' }).expect(200);
      expect(paid.body.order.status).toBe('paid');
      expect(await balance()).toBe(0);
      expect((await t.http().post(`/api/v1/shop/orders/${id}/pay`).set(auth(user)).send({ payWith: 'wallet' }).expect(409)).body.code).toBe('ORDER_NOT_PAYABLE');
    });

    it('paying one pending order from the wallet in parallel debits once and refunds nothing', async () => {
      const a = await createProduct();
      const res = await order([{ productId: a.id, qty: 1 }], 'gateway').expect(201);
      await fund(2_000_000);
      const results = await Promise.all([1, 2, 3].map(() =>
        t.http().post(`/api/v1/shop/orders/${res.body.order.id}/pay`).set(auth(user)).send({ payWith: 'wallet' })));
      expect(results.filter((r) => r.status === 200).length).toBeGreaterThanOrEqual(1);
      expect(await balance()).toBe(750_000);
      expect(await t.mongo.collection('wallet_entries').countDocuments({ kind: 'shop_refund' })).toBe(0);
    });

    it('money arriving for an order cancelled meanwhile is refunded to the wallet', async () => {
      const a = await createProduct();
      const res = await order([{ productId: a.id, qty: 1 }], 'gateway').expect(201);
      await t.http().post(`/api/v1/shop/orders/${res.body.order.id}/cancel`).set(auth(user)).expect(200);
      await payAndCallback(res.body.redirectUrl);
      await payAndCallback(res.body.redirectUrl);
      expect(await balance()).toBe(1_250_000);
      const tx = await t.http().get('/api/v1/wallet/transactions').set(auth(user)).expect(200);
      expect(tx.body.items[0]).toMatchObject({ kind: 'shop_refund', amount: 1_250_000 });
    });
  });

  describe('order lifecycle', () => {
    let orderId: string;
    let productId: string;
    beforeEach(async () => {
      productId = (await createProduct()).id;
      await fund(1_250_000);
      orderId = (await order([{ productId, qty: 1 }], 'wallet').expect(201)).body.order.id;
    });
    const setStatus = (status: string) => t.http().patch(`/api/v1/admin/shop/orders/${orderId}/status`).set(auth(admin)).send({ status });

    it('owner sees own orders only', async () => {
      const mine = await t.http().get('/api/v1/shop/orders').set(auth(user)).expect(200);
      expect(mine.body.items.map((o: { id: string }) => o.id)).toEqual([orderId]);
      await createUser(t, '09120000402');
      const other = (await login(t, '09120000402')).token;
      await t.http().get(`/api/v1/shop/orders/${orderId}`).set(auth(other)).expect(404);
      await t.http().post(`/api/v1/shop/orders/${orderId}/cancel`).set(auth(other)).expect(404);
      expect((await t.http().get('/api/v1/shop/orders').set(auth(other)).expect(200)).body.items).toEqual([]);
    });

    it('owner can only cancel unpaid orders', async () => {
      expect((await t.http().post(`/api/v1/shop/orders/${orderId}/cancel`).set(auth(user)).expect(409)).body.code).toBe('ORDER_NOT_CANCELLABLE');
    });

    it('admin moves the order through processing → shipped → delivered; illegal jumps are 409', async () => {
      expect((await setStatus('delivered').expect(409)).body.code).toBe('INVALID_ORDER_TRANSITION');
      await setStatus('processing').expect(200);
      await setStatus('shipped').expect(200);
      const done = await setStatus('delivered').expect(200);
      expect(done.body.status).toBe('delivered');
      expect(done.body.history.map((h: { status: string }) => h.status)).toEqual(['pending_payment', 'paid', 'processing', 'shipped', 'delivered']);
      expect((await setStatus('cancelled').expect(409)).body.code).toBe('INVALID_ORDER_TRANSITION');
      const list = await t.http().get('/api/v1/admin/shop/orders').query({ status: 'delivered' }).set(auth(admin)).expect(200);
      expect(list.body.items[0]).toMatchObject({ id: orderId, user: { mobile: '09120000401' } });
    });

    it('admin cancelling a paid order refunds the wallet once and restocks', async () => {
      await setStatus('cancelled').expect(200);
      await setStatus('cancelled').expect(409);
      expect(await balance()).toBe(1_250_000);
      expect(await stockOf(productId)).toBe(5);
    });

    it('owner cancelling an unpaid order restocks', async () => {
      const res = await order([{ productId, qty: 2 }], 'gateway').expect(201);
      expect(await stockOf(productId)).toBe(2);
      const c = await t.http().post(`/api/v1/shop/orders/${res.body.order.id}/cancel`).set(auth(user)).expect(200);
      expect(c.body.status).toBe('cancelled');
      expect(await stockOf(productId)).toBe(4);
    });
  });
});
