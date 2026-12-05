import { Types } from 'mongoose';
import { createTestApp, TestApp } from './test-app.js';
import { adminLogin, auth, createUser, login, nationalIdFor, uploadFile } from './helpers.js';
import { eventually, makeCoach } from './training-helpers.js';
import { WalletService } from '../src/wallet/wallet.service.js';
import { ExpiryJob } from '../src/shop/expiry.job.js';

const SHIPPING = {
  fullName: 'سارا محمدی',
  mobile: '09121600099',
  provinceId: 'fars',
  cityId: 'fars-shiraz',
  address: 'شیراز، خیابان زند، کوچه ۱۲، پلاک ۴',
  postalCode: '7134567890',
};
const DAY = 86_400_000;

type N = { type: string; title: string; body?: string; data?: Record<string, unknown> };
interface Seller {
  token: string;
  userId: string;
  store: { id: string; slug: string; name: string };
}

describe('marketplace (sellers)', () => {
  let t: TestApp;
  let admin: string;
  let buyer: string;
  let buyerId: Types.ObjectId;
  beforeAll(async () => { t = await createTestApp(); });
  afterAll(async () => { await t.close(); });
  beforeEach(async () => {
    await t.reset();
    admin = (await adminLogin(t)).token;
    buyerId = (await createUser(t, '09121600099'))._id;
    buyer = (await login(t, '09121600099')).token;
  });

  const wallet = () => t.app.get(WalletService);
  const fund = (userId: Types.ObjectId | string, amount: number) =>
    wallet().credit(userId, amount, { kind: 'adjustment', description: 'شارژ', idempotencyKey: `fund:${userId}:${amount}:${Math.random()}` });
  const stockOf = async (id: string) => (await t.mongo.collection('products').findOne({ _id: new Types.ObjectId(id) }))!.stock;

  const sellerApplication = async (token: string, mobile: string, over: Record<string, unknown> = {}) => ({
    role: 'seller',
    firstName: 'حسین',
    lastName: 'پارسا',
    nationalId: nationalIdFor(mobile),
    termsAccepted: true,
    provinceId: 'fars',
    cityId: 'fars-shiraz',
    photoFileId: await uploadFile(t, token, 'photo'),
    storeName: 'ورزش‌سرای پارس',
    storeDescription: 'لوازم ورزشی رزمی',
    ...over,
  });

  const makeSeller = async (mobile: string, storeName: string): Promise<Seller> => {
    const user = await createUser(t, mobile);
    const token = (await login(t, mobile)).token;
    const app = await t.http().post('/api/v1/registrations').set(auth(token)).send(await sellerApplication(token, mobile, { storeName })).expect(201);
    await t.http().post(`/api/v1/admin/registrations/${app.body.id}/approve`).set(auth(admin)).expect(200);
    const store = (await t.http().get('/api/v1/seller/store').set(auth(token)).expect(200)).body;
    return { token, userId: String(user._id), store };
  };

  const product = (over: Record<string, unknown> = {}) => ({
    title: 'دستکش بوکس',
    slug: `p-${Math.random().toString(36).slice(2, 8)}`,
    description: 'دستکش چرمی',
    price: 200_000,
    category: 'تجهیزات',
    stock: 10,
    ...over,
  });
  const sellerProduct = async (s: Seller, over: Record<string, unknown> = {}) =>
    (await t.http().post('/api/v1/seller/products').set(auth(s.token)).send(product(over)).expect(201)).body as { id: string; slug: string };
  const sekoProduct = async (over: Record<string, unknown> = {}) =>
    (await t.http().post('/api/v1/admin/shop/products').set(auth(admin)).send(product(over)).expect(201)).body as { id: string; slug: string };
  const order = (items: { productId: string; qty: number }[], payWith: 'wallet' | 'gateway' = 'wallet') =>
    t.http().post('/api/v1/shop/orders').set(auth(buyer)).send({ items, payWith, shipping: SHIPPING });

  describe('contracts and coach store links', () => {
    it('each store has its contracted commission, and the coach link pays the coach 10% of the price out of it', async () => {
      const coach = await makeCoach(t, '09121600040', '4318');
      await t.mongo.collection('users').updateOne({ _id: buyerId }, { $push: { roles: { role: 'student', status: 'approved' } } as never });
      await t.mongo.collection('coach_links').insertOne({ studentId: buyerId, coachId: new Types.ObjectId(coach.id), status: 'active', source: 'student', createdAt: new Date(Date.now() - 8 * DAY) });
      const s = await makeSeller('09121600030', 'فروشگاه قراردادی');
      const stores = (await t.http().get('/api/v1/admin/shop/stores').set(auth(admin)).expect(200)).body.items;
      const pdf = await uploadFile(t, admin, 'document');
      await t.http().patch(`/api/v1/admin/shop/stores/${stores[0].id}`).set(auth(admin)).send({ commissionPercent: 150 }).expect(400);
      const saved = await t.http().patch(`/api/v1/admin/shop/stores/${stores[0].id}`).set(auth(admin))
        .send({ commissionPercent: 15, contractNumber: 'S-12', contractDate: '۱۴۰۵/۰۹/۰۱', contractFileId: pdf }).expect(200);
      expect(saved.body).toMatchObject({ commissionPercent: 15, contractNumber: 'S-12', contractFileId: pdf, active: true });
      const pub = (await t.http().get(`/api/v1/shop/stores/${s.store.slug}`).expect(200)).body.store;
      expect(pub).not.toHaveProperty('commissionPercent');
      expect(pub).not.toHaveProperty('contractNumber');

      const p = await sellerProduct(s, { price: 1_000_000 });
      await fund(buyerId, 2_000_000);
      const o = await t.http().post('/api/v1/shop/orders').set(auth(buyer)).send({ items: [{ productId: p.id, qty: 1 }], payWith: 'wallet', shipping: SHIPPING, ref: '4318' }).expect(201);
      // a later change of the contract does not touch a paid order
      await t.http().patch(`/api/v1/admin/shop/stores/${stores[0].id}`).set(auth(admin)).send({ commissionPercent: 50 }).expect(200);
      await t.http().post(`/api/v1/seller/orders/${o.body.order.id}/ship`).set(auth(s.token)).send({ trackingCode: '123' }).expect(200);
      await t.http().post(`/api/v1/shop/orders/${o.body.order.id}/parts/${s.userId}/confirm`).set(auth(buyer)).expect(200);
      expect(await wallet().balance(s.userId)).toBe(850_000);
      await eventually(async () => expect(await wallet().balance(coach.id)).toBe(100_000));
      const a = (await t.http().get('/api/v1/coach/analytics').set(auth(coach.token)).expect(200)).body;
      expect(a.transactions[0]).toMatchObject({ source: 'store', gross: 1_000_000, coach: 100_000, platform: 50_000 });
    });
  });

  describe('application and store', () => {
    it('suspending a seller hides their store and products; reactivating the account does not reopen the store', async () => {
      const s = await makeSeller('09121600030', 'فروشگاه تعلیقی');
      const p = await sellerProduct(s);
      await t.http().get(`/api/v1/shop/products/${p.slug}`).expect(200);
      await t.http().patch(`/api/v1/admin/users/${s.userId}/status`).set(auth(admin)).send({ suspended: true, reason: 'تخلف' }).expect(200);
      await t.http().get(`/api/v1/shop/products/${p.slug}`).expect(404);
      await t.http().get(`/api/v1/shop/stores/${s.store.slug}`).expect(404);
      await t.http().patch(`/api/v1/admin/users/${s.userId}/status`).set(auth(admin)).send({ suspended: false }).expect(200);
      await t.http().get(`/api/v1/shop/products/${p.slug}`).expect(404); // the admin reopens the store deliberately
    });

    it('a seller applies with a store name; approval creates the store', async () => {
      const mobile = '09121600001';
      await createUser(t, mobile);
      const token = (await login(t, mobile)).token;
      const licence = await uploadFile(t, token, 'document');
      const app = await t.http().post('/api/v1/registrations').set(auth(token))
        .send(await sellerApplication(token, mobile, { businessLicenseFileId: licence })).expect(201);
      const mine = (await t.http().get('/api/v1/registrations/mine').set(auth(token)).expect(200)).body[0];
      expect(mine.items.map((i: { key: string }) => i.key).sort()).toEqual(['businessLicense', 'personal', 'photo']);
      await t.http().get('/api/v1/seller/store').set(auth(token)).expect(403);

      await t.http().post(`/api/v1/admin/registrations/${app.body.id}/approve`).set(auth(admin)).expect(200);
      const store = await t.http().get('/api/v1/seller/store').set(auth(token)).expect(200);
      expect(store.body).toMatchObject({
        name: 'ورزش‌سرای پارس', description: 'لوازم ورزشی رزمی', provinceId: 'fars', cityId: 'fars-shiraz', active: true,
        logoFileId: mine.data.photoFileId,
      });
      expect(store.body.slug).toMatch(/^[\p{L}\p{N}]+(?:-[\p{L}\p{N}]+)*$/u);
      // the logo is public so the store page can show it
      expect((await t.mongo.collection('storedfiles').findOne({ _id: new Types.ObjectId(store.body.logoFileId) }))!.public).toBe(true);
      const pub = await t.http().get(`/api/v1/shop/stores/${encodeURIComponent(store.body.slug)}`).expect(200);
      expect(pub.body.store).toMatchObject({ name: 'ورزش‌سرای پارس', cityName: expect.any(String) });
    });

    it('the licence is optional, the store name is required (2–60), and the registration toggle applies', async () => {
      const mobile = '09121600002';
      await createUser(t, mobile);
      const token = (await login(t, mobile)).token;
      for (const bad of [{ storeName: 'x' }, { storeName: 'ا'.repeat(61) }, { storeName: undefined }, { photoFileId: undefined }]) {
        await t.http().post('/api/v1/registrations').set(auth(token)).send({ ...(await sellerApplication(token, mobile)), ...bad }).expect(400);
      }
      await t.http().patch('/api/v1/admin/settings').set(auth(admin)).send({ registrationOpen: { seller: false } }).expect(200);
      await t.http().post('/api/v1/registrations').set(auth(token)).send(await sellerApplication(token, mobile)).expect(403);
      await t.http().patch('/api/v1/admin/settings').set(auth(admin)).send({ registrationOpen: { seller: true } }).expect(200);
      await t.http().post('/api/v1/registrations').set(auth(token)).send(await sellerApplication(token, mobile)).expect(201);
    });

    it('two stores with the same name get different slugs', async () => {
      const a = await makeSeller('09121600003', 'فروشگاه ورزشی');
      const b = await makeSeller('09121600004', 'فروشگاه ورزشی');
      expect(a.store.slug).not.toBe(b.store.slug);
    });

    it('a seller edits name, description, logo and city; the slug stays', async () => {
      const s = await makeSeller('09121600005', 'فروشگاه اول');
      const logo = await uploadFile(t, s.token, 'photo');
      const r = await t.http().patch('/api/v1/seller/store').set(auth(s.token))
        .send({ name: 'فروشگاه دوم', description: 'تازه', logoFileId: logo, provinceId: 'tehran', cityId: 'tehran-tehran', slug: 'hacked' }).expect(200);
      expect(r.body).toMatchObject({ name: 'فروشگاه دوم', description: 'تازه', logoFileId: logo, cityId: 'tehran-tehran', slug: s.store.slug });
      await t.http().patch('/api/v1/seller/store').set(auth(s.token)).send({ provinceId: 'fars', cityId: 'tehran-tehran' }).expect(422);
      const foreign = await uploadFile(t, buyer, 'photo');
      expect((await t.http().patch('/api/v1/seller/store').set(auth(s.token)).send({ logoFileId: foreign }).expect(400)).body.code).toBe('FILE_NOT_OWNED');
    });
  });

  describe('seller products', () => {
    it('CRUD on own products; live at once; shows «فروشنده» on the public shop', async () => {
      const s = await makeSeller('09121600010', 'فروشگاه پارس');
      const photo = await uploadFile(t, s.token, 'photo');
      const p = await t.http().post('/api/v1/seller/products').set(auth(s.token))
        .send(product({ slug: 'gloves', imageFileIds: [photo], sellerId: new Types.ObjectId().toHexString() })).expect(201);
      expect(p.body).toMatchObject({ slug: 'gloves', active: true, stock: 10 });
      expect(String((await t.mongo.collection('products').findOne({ slug: 'gloves' }))!.sellerId)).toBe(s.userId);
      await t.http().patch(`/api/v1/seller/products/${p.body.id}`).set(auth(s.token)).send({ stock: 3, price: 210_000 }).expect(200);
      const mine = await t.http().get('/api/v1/seller/products').set(auth(s.token)).expect(200);
      expect(mine.body.items).toHaveLength(1);
      expect(mine.body.items[0]).toMatchObject({ stock: 3, price: 210_000 });

      await sekoProduct({ slug: 'seko-own' });
      const pub = await t.http().get('/api/v1/shop/products').expect(200);
      const bySlug = Object.fromEntries(pub.body.items.map((i: { slug: string }) => [i.slug, i]));
      expect(bySlug.gloves.seller).toEqual({ name: 'فروشگاه پارس', slug: s.store.slug });
      expect(bySlug['seko-own'].seller).toBeNull();
      expect((await t.http().get('/api/v1/shop/products/gloves').expect(200)).body.seller).toEqual({ name: 'فروشگاه پارس', slug: s.store.slug });
      const page = await t.http().get(`/api/v1/shop/stores/${encodeURIComponent(s.store.slug)}`).expect(200);
      expect(page.body.items.map((i: { slug: string }) => i.slug)).toEqual(['gloves']);

      // same validation as admin products
      for (const bad of [{ price: 0 }, { price: 10.5 }, { stock: -1 }, { slug: 'bad slug' }]) {
        expect((await t.http().post('/api/v1/seller/products').set(auth(s.token)).send(product(bad)).expect(400)).body.code).toBe('VALIDATION_ERROR');
      }
      expect((await t.http().post('/api/v1/seller/products').set(auth(s.token)).send(product({ slug: 'seko-own' })).expect(409)).body.code).toBe('SLUG_TAKEN');
    });

    it('IDOR: a seller cannot see or change another seller’s or SEKO’s products, nor use foreign images', async () => {
      const a = await makeSeller('09121600011', 'فروشگاه الف');
      const b = await makeSeller('09121600012', 'فروشگاه ب');
      const pa = await sellerProduct(a);
      const seko = await sekoProduct();
      for (const id of [pa.id, seko.id, 'nope']) {
        await t.http().patch(`/api/v1/seller/products/${id}`).set(auth(b.token)).send({ price: 1000 }).expect(404);
      }
      expect((await t.http().get('/api/v1/seller/products').set(auth(b.token)).expect(200)).body.items).toEqual([]);
      expect(await t.mongo.collection('products').countDocuments({ price: 1000 })).toBe(0);
      const foreign = await uploadFile(t, a.token, 'photo');
      expect((await t.http().post('/api/v1/seller/products').set(auth(b.token)).send(product({ imageFileIds: [foreign] })).expect(400)).body.code).toBe('FILE_NOT_OWNED');
      expect((await t.http().patch(`/api/v1/seller/products/${(await sellerProduct(b)).id}`).set(auth(b.token)).send({ imageFileIds: [foreign] }).expect(400)).body.code).toBe('FILE_NOT_OWNED');
      // non-sellers have no seller area
      await t.http().get('/api/v1/seller/products').set(auth(buyer)).expect(403);
      await t.http().get('/api/v1/seller/products').set(auth(admin)).expect(403);
    });

    it('the admin can deactivate a seller product; the seller cannot switch it back on', async () => {
      const s = await makeSeller('09121600013', 'فروشگاه ج');
      const p = await sellerProduct(s, { slug: 'blocked' });
      await t.http().patch(`/api/v1/admin/shop/products/${p.id}`).set(auth(admin)).send({ active: false }).expect(200);
      await t.http().get('/api/v1/shop/products/blocked').expect(404);
      expect((await t.http().patch(`/api/v1/seller/products/${p.id}`).set(auth(s.token)).send({ active: true }).expect(409)).body.code).toBe('PRODUCT_BLOCKED');
      await t.http().patch(`/api/v1/admin/shop/products/${p.id}`).set(auth(admin)).send({ active: true }).expect(200);
      await t.http().get('/api/v1/shop/products/blocked').expect(200);
    });

    it('admin lists products with the seller and filters by seller', async () => {
      const s = await makeSeller('09121600014', 'فروشگاه د');
      await sellerProduct(s, { slug: 'by-seller' });
      await sekoProduct({ slug: 'by-seko' });
      const all = await t.http().get('/api/v1/admin/shop/products').set(auth(admin)).expect(200);
      const row = all.body.items.find((i: { slug: string }) => i.slug === 'by-seller');
      expect(row).toMatchObject({ sellerId: s.userId, seller: { name: 'فروشگاه د', slug: s.store.slug } });
      const mine = await t.http().get('/api/v1/admin/shop/products').query({ seller: s.userId }).set(auth(admin)).expect(200);
      expect(mine.body.items.map((i: { slug: string }) => i.slug)).toEqual(['by-seller']);
      const seko = await t.http().get('/api/v1/admin/shop/products').query({ seller: 'seko' }).set(auth(admin)).expect(200);
      expect(seko.body.items.map((i: { slug: string }) => i.slug)).toEqual(['by-seko']);
    });
  });

  describe('store deactivation', () => {
    it('hides the store’s products from the shop, its page and new orders', async () => {
      const s = await makeSeller('09121600020', 'فروشگاه ه');
      const p = await sellerProduct(s, { slug: 'hidden-soon' });
      const stores = await t.http().get('/api/v1/admin/shop/stores').set(auth(admin)).expect(200);
      expect(stores.body.items[0]).toMatchObject({ id: s.store.id, name: 'فروشگاه ه', active: true, productCount: 1, owner: { mobile: '09121600020' } });
      await t.http().patch(`/api/v1/admin/shop/stores/${s.store.id}`).set(auth(admin)).send({ active: false }).expect(200);
      expect((await t.http().get('/api/v1/shop/products').expect(200)).body.items).toEqual([]);
      await t.http().get('/api/v1/shop/products/hidden-soon').expect(404);
      await t.http().get(`/api/v1/shop/stores/${encodeURIComponent(s.store.slug)}`).expect(404);
      await fund(buyerId, 1_000_000);
      expect((await order([{ productId: p.id, qty: 1 }]).expect(400)).body.code).toBe('PRODUCT_UNAVAILABLE');
      // the seller still sees their store and products
      expect((await t.http().get('/api/v1/seller/store').set(auth(s.token)).expect(200)).body.active).toBe(false);
      await t.http().patch(`/api/v1/admin/shop/stores/${s.store.id}`).set(auth(admin)).send({ active: true }).expect(200);
      expect((await t.http().get('/api/v1/shop/products').expect(200)).body.items).toHaveLength(1);
    });
  });

  describe('orders split by seller', () => {
    let a: Seller;
    let b: Seller;
    let seko: { id: string };
    let pa: { id: string };
    let pb: { id: string };
    let orderId: string;
    beforeEach(async () => {
      a = await makeSeller('09121600030', 'فروشگاه الف');
      b = await makeSeller('09121600031', 'فروشگاه ب');
      seko = await sekoProduct({ price: 1_000_000, stock: 5 });
      pa = await sellerProduct(a, { price: 200_000, stock: 5 });
      pb = await sellerProduct(b, { price: 150_000, stock: 5 });
      await fund(buyerId, 2_000_000);
      const r = await order([{ productId: seko.id, qty: 1 }, { productId: pa.id, qty: 2 }, { productId: pb.id, qty: 1 }]).expect(201);
      orderId = r.body.order.id;
    });
    const sellerOrder = (s: Seller, id = orderId) => t.http().get(`/api/v1/seller/orders/${id}`).set(auth(s.token));
    const act = (s: Seller, action: 'process' | 'ship' | 'cancel', body: Record<string, unknown> = {}) =>
      t.http().post(`/api/v1/seller/orders/${orderId}/${action}`).set(auth(s.token)).send(body);
    const confirm = (key: string) => t.http().post(`/api/v1/shop/orders/${orderId}/parts/${key}/confirm`).set(auth(buyer));
    const buyerOrder = async () => (await t.http().get(`/api/v1/shop/orders/${orderId}`).set(auth(buyer)).expect(200)).body;

    it('is paid once and split into one part per seller', async () => {
      expect(await wallet().balance(buyerId)).toBe(2_000_000 - 1_550_000);
      expect(await t.mongo.collection('wallet_entries').countDocuments({ userId: buyerId, kind: 'shop_order' })).toBe(1);
      const o = await buyerOrder();
      expect(o).toMatchObject({ status: 'paid', total: 1_550_000 });
      const parts = Object.fromEntries(o.parts.map((p: { key: string }) => [p.key, p]));
      expect(parts.seko).toMatchObject({ subtotal: 1_000_000, status: 'paid', store: null });
      expect(parts[a.userId]).toMatchObject({ subtotal: 400_000, status: 'paid', store: { name: 'فروشگاه الف', slug: a.store.slug } });
      expect(parts[b.userId]).toMatchObject({ subtotal: 150_000, status: 'paid' });
      expect(o.parts[0]).not.toHaveProperty('payout');
      expect(o.items.find((i: { productId: string }) => i.productId === pa.id).sellerId).toBe(a.userId);
    });

    it('a seller sees only orders with their items, only their items, and the shipping address', async () => {
      const list = await t.http().get('/api/v1/seller/orders').set(auth(a.token)).expect(200);
      expect(list.body.items).toHaveLength(1);
      const o = list.body.items[0];
      expect(o.items.map((i: { productId: string }) => i.productId)).toEqual([pa.id]);
      expect(o.part).toMatchObject({ subtotal: 400_000, status: 'paid' });
      expect(o.shipping).toMatchObject({ fullName: 'سارا محمدی', postalCode: '7134567890' });
      expect(o).not.toHaveProperty('total');
      expect(o).not.toHaveProperty('parts');
      // another seller with no items in an order → 404, not even its existence
      const c = await makeSeller('09121600032', 'فروشگاه پ');
      expect((await t.http().get('/api/v1/seller/orders').set(auth(c.token)).expect(200)).body.items).toEqual([]);
      await sellerOrder(c).expect(404);
      await t.http().post(`/api/v1/seller/orders/${orderId}/process`).set(auth(c.token)).expect(404);
      // filter by part status
      expect((await t.http().get('/api/v1/seller/orders').query({ status: 'shipped' }).set(auth(a.token)).expect(200)).body.items).toEqual([]);
      expect((await t.http().get('/api/v1/seller/orders').query({ status: 'paid' }).set(auth(a.token)).expect(200)).body.items).toHaveLength(1);
    });

    it('shipping needs a tracking code; the buyer is notified; other parts are untouched', async () => {
      await act(a, 'process').expect(200);
      expect((await act(a, 'ship').expect(400)).body.code).toBe('VALIDATION_ERROR');
      const r = await act(a, 'ship', { trackingCode: '۱۲۳۴۵۶۷۸۹۰' }).expect(200);
      expect(r.body.part).toMatchObject({ status: 'shipped', trackingCode: '1234567890', shippedAt: expect.any(String) });
      expect((await act(a, 'ship', { trackingCode: '1' }).expect(409)).body.code).toBe('INVALID_PART_TRANSITION');
      const o = await buyerOrder();
      expect(o.parts.find((p: { key: string }) => p.key === b.userId).status).toBe('paid');
      expect(o.parts.find((p: { key: string }) => p.key === a.userId).trackingCode).toBe('1234567890');
      const n = await eventually(async () => {
        const items: N[] = (await t.http().get('/api/v1/notifications').set(auth(buyer)).expect(200)).body.items;
        const x = items.find((i) => i.type === 'order_part_shipped');
        if (!x) throw new Error('none');
        return x;
      });
      expect(n.body).toContain('۱۲۳۴۵۶۷۸۹۰');
    });

    it('the seller is notified when an order with their items is paid', async () => {
      const n = await eventually(async () => {
        const items: N[] = (await t.http().get('/api/v1/notifications').set(auth(a.token)).expect(200)).body.items;
        const x = items.find((i) => i.type === 'seller_order_paid');
        if (!x) throw new Error('none');
        return x;
      });
      expect(n.data).toMatchObject({ orderId });
    });

    it('a seller cancelling refunds only their part and restocks only their items (once)', async () => {
      const before = await wallet().balance(buyerId);
      expect((await act(a, 'cancel').expect(400)).body.code).toBe('VALIDATION_ERROR');
      const r = await act(a, 'cancel', { reason: 'ناموجود در انبار' }).expect(200);
      expect(r.body.part).toMatchObject({ status: 'cancelled', cancelReason: 'ناموجود در انبار' });
      await act(a, 'cancel', { reason: 'دوباره' }).expect(409);
      expect(await wallet().balance(buyerId)).toBe(before + 400_000);
      expect(await stockOf(pa.id)).toBe(5);
      expect(await stockOf(pb.id)).toBe(4);
      expect(await stockOf(seko.id)).toBe(4);
      const o = await buyerOrder();
      expect(o.status).toBe('paid');
      expect(o.parts.find((p: { key: string }) => p.key === b.userId).status).toBe('paid');
      await eventually(async () => {
        const items: N[] = (await t.http().get('/api/v1/notifications').set(auth(buyer)).expect(200)).body.items;
        if (!items.some((i) => i.type === 'order_part_cancelled')) throw new Error('none');
      });
    });

    it('a shipped part cannot be cancelled by the seller', async () => {
      await act(b, 'ship', { trackingCode: '55' }).expect(200);
      expect((await act(b, 'cancel', { reason: 'دیر شد' }).expect(409)).body.code).toBe('INVALID_PART_TRANSITION');
    });

    it('buyer confirms receipt → the seller is paid minus commission, once', async () => {
      await t.http().patch('/api/v1/admin/settings').set(auth(admin)).send({ sellerCommissionPercent: 15 }).expect(200);
      expect((await confirm(a.userId).expect(409)).body.code).toBe('PART_NOT_SHIPPED');
      await act(a, 'ship', { trackingCode: '777' }).expect(200);
      // another buyer cannot confirm
      await createUser(t, '09121600098');
      const other = (await login(t, '09121600098')).token;
      await t.http().post(`/api/v1/shop/orders/${orderId}/parts/${a.userId}/confirm`).set(auth(other)).expect(404);
      const r = await confirm(a.userId).expect(200);
      expect(r.body.parts.find((p: { key: string }) => p.key === a.userId)).toMatchObject({ status: 'delivered', deliveredAt: expect.any(String) });
      await confirm(a.userId).expect(200);
      // the 15% set after payment does not touch this order: the rate is fixed when paid
      expect(await wallet().balance(a.userId)).toBe(360_000);
      const entries = await t.mongo.collection('wallet_entries').find({ userId: new Types.ObjectId(a.userId) }).toArray();
      expect(entries).toHaveLength(1);
      expect(entries[0]).toMatchObject({ kind: 'shop_sale', amount: 360_000 });
      const seller = await sellerOrder(a).expect(200);
      expect(seller.body.part).toMatchObject({ status: 'delivered', payout: 360_000, settledAt: expect.any(String) });
      expect(await wallet().balance(b.userId)).toBe(0);
    });

    it('commission rounds down to whole Toman', async () => {
      await t.http().patch('/api/v1/admin/settings').set(auth(admin)).send({ sellerCommissionPercent: 7 }).expect(200);
      const later = (await order([{ productId: pb.id, qty: 1 }]).expect(201)).body.order.id;
      await t.http().post(`/api/v1/seller/orders/${later}/ship`).set(auth(b.token)).send({ trackingCode: '9' }).expect(200);
      await t.http().post(`/api/v1/shop/orders/${later}/parts/${b.userId}/confirm`).set(auth(buyer)).expect(200);
      expect(await wallet().balance(b.userId)).toBe(139_500); // 150 000 × 0.93
      await t.http().patch('/api/v1/admin/settings').set(auth(admin)).send({ sellerCommissionPercent: 51 }).expect(400);
      await t.http().patch('/api/v1/admin/settings').set(auth(admin)).send({ sellerCommissionPercent: 7.5 }).expect(400);
    });

    it('a shipped part settles automatically 10 days after shipping', async () => {
      await act(a, 'ship', { trackingCode: '1' }).expect(200);
      const job = t.app.get(ExpiryJob);
      expect((await job.run(new Date(Date.now() + 9 * DAY))).partsSettled).toBe(0);
      expect(await wallet().balance(a.userId)).toBe(0);
      expect((await job.run(new Date(Date.now() + 10 * DAY + 60_000))).partsSettled).toBe(1);
      expect(await wallet().balance(a.userId)).toBe(360_000);
      expect((await job.run(new Date(Date.now() + 11 * DAY))).partsSettled).toBe(0);
      expect(await wallet().balance(a.userId)).toBe(360_000);
      expect((await buyerOrder()).parts.find((p: { key: string }) => p.key === a.userId).status).toBe('delivered');
    });

    it('a buyer dispute on a shipped part stops automatic payout; the admin can refund it', async () => {
      await act(a, 'ship', { trackingCode: '1' }).expect(200);
      const dispute = (body: Record<string, unknown>) =>
        t.http().post(`/api/v1/shop/orders/${orderId}/parts/${a.userId}/dispute`).set(auth(buyer)).send(body);
      await dispute({ reason: 'x' }).expect(400); // a reason of a few words is required
      await dispute({ reason: 'بسته هنوز نرسیده و کد رهگیری نامعتبر است' }).expect(200);
      expect((await buyerOrder()).parts.find((p: { key: string }) => p.key === a.userId)).toMatchObject({ status: 'shipped', disputed: true });

      const job = t.app.get(ExpiryJob);
      expect((await job.run(new Date(Date.now() + 30 * DAY))).partsSettled).toBe(0);
      expect(await wallet().balance(a.userId)).toBe(0);

      // Resolution: the admin cancels the shipped part → the buyer is refunded, the seller is never paid.
      const before = await wallet().balance(String(buyerId));
      await t.http().patch(`/api/v1/admin/shop/orders/${orderId}/status`).set(auth(admin)).send({ status: 'cancelled', sellerId: a.userId }).expect(200);
      expect(await wallet().balance(String(buyerId))).toBe(before + 400_000);
      expect(await wallet().balance(a.userId)).toBe(0);
    });

    it('only the buyer can dispute, only a shipped and unsettled part', async () => {
      const dispute = (token: string) =>
        t.http().post(`/api/v1/shop/orders/${orderId}/parts/${a.userId}/dispute`).set(auth(token)).send({ reason: 'کالا آسیب دیده رسیده است' });
      expect((await dispute(buyer).expect(409)).body.code).toBe('PART_NOT_SHIPPED');
      await act(a, 'ship', { trackingCode: '1' }).expect(200);
      await dispute(a.token).expect(404);
      await confirm(a.userId).expect(200); // delivered and settled
      expect((await dispute(buyer).expect(409)).body.code).toBe('PART_NOT_SHIPPED');
    });

    it('the admin moves the SEKO part; the order status follows its parts', async () => {
      const set = (body: Record<string, unknown>) => t.http().patch(`/api/v1/admin/shop/orders/${orderId}/status`).set(auth(admin)).send(body);
      await set({ status: 'processing' }).expect(200);
      expect((await buyerOrder()).parts.find((p: { key: string }) => p.key === 'seko').status).toBe('processing');
      expect((await buyerOrder()).status).toBe('processing');
      // every live part delivered → order delivered
      await set({ status: 'shipped', trackingCode: '۴۲' }).expect(200);
      // in an order with sellers, SEKO's shipment is announced like the others
      await eventually(async () => {
        const items: N[] = (await t.http().get('/api/v1/notifications').set(auth(buyer)).expect(200)).body.items;
        if (!items.some((i) => i.type === 'order_part_shipped' && i.title.includes('فروشگاه سِکو') && i.body?.includes('۴۲'))) throw new Error('none');
      });
      await set({ status: 'delivered' }).expect(200);
      await act(a, 'ship', { trackingCode: '1' }).expect(200);
      await confirm(a.userId).expect(200);
      await act(b, 'cancel', { reason: 'ناموجود' }).expect(200);
      expect((await buyerOrder()).status).toBe('delivered');
      // the admin can also act on a seller's part (disputes)
      const admList = await t.http().get('/api/v1/admin/shop/orders').set(auth(admin)).expect(200);
      expect(admList.body.items[0].parts.find((p: { key: string }) => p.key === a.userId)).toMatchObject({ payout: 360_000, store: { name: 'فروشگاه الف' } });
    });

    it('the admin can cancel a seller part, refunding it', async () => {
      const before = await wallet().balance(buyerId);
      await t.http().patch(`/api/v1/admin/shop/orders/${orderId}/status`).set(auth(admin)).send({ status: 'cancelled', sellerId: b.userId }).expect(200);
      expect(await wallet().balance(buyerId)).toBe(before + 150_000);
      expect(await stockOf(pb.id)).toBe(5);
    });

    it('seller dashboard: sales this month, parts to ship, settled income', async () => {
      await act(a, 'ship', { trackingCode: '1' }).expect(200);
      await confirm(a.userId).expect(200);
      const d = await t.http().get('/api/v1/seller/dashboard').set(auth(a.token)).expect(200);
      expect(d.body).toMatchObject({ salesThisMonth: 400_000, toShip: 0, settledIncome: 360_000, productCount: 1 });
      const db = await t.http().get('/api/v1/seller/dashboard').set(auth(b.token)).expect(200);
      expect(db.body).toMatchObject({ salesThisMonth: 150_000, toShip: 1, settledIncome: 0 });
    });
  });

  it('a gateway-paid order is split the same way', async () => {
    const s = await makeSeller('09121600040', 'فروشگاه و');
    const p = await sellerProduct(s, { price: 300_000 });
    const r = await order([{ productId: p.id, qty: 1 }], 'gateway').expect(201);
    expect(r.body.order.parts).toEqual([]);
    const trackId = r.body.redirectUrl.split('/').pop();
    const cb = await t.http().post(`/api/v1/payments/mock-gateway/${trackId}`).send({ success: true }).expect(303);
    const u = new URL(cb.headers.location, 'http://x');
    await t.http().get(u.pathname + u.search).expect(302);
    const o = (await t.http().get(`/api/v1/shop/orders/${r.body.order.id}`).set(auth(buyer)).expect(200)).body;
    expect(o.parts).toEqual([expect.objectContaining({ key: s.userId, subtotal: 300_000, status: 'paid' })]);
  });
});
