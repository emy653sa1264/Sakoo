import { createTestApp, TestApp } from './test-app.js';
import { createUser } from './helpers.js';
import { seedCommerce } from '../src/seed/seed-commerce.js';
import { WalletService } from '../src/wallet/wallet.service.js';

describe('commerce seed', () => {
  let t: TestApp;
  beforeAll(async () => { t = await createTestApp(); });
  afterAll(async () => { await t.close(); });
  beforeEach(async () => { await t.reset(); });

  it('creates wallets, a tuition payment, a pending withdrawal, products and posts — and is idempotent', async () => {
    const coach = await createUser(t, '09120000001');
    const student = await createUser(t, '09120000011');
    await t.mongo.collection('users').updateOne({ _id: coach._id }, { $push: { roles: { role: 'coach', status: 'approved' } } as never });
    await t.mongo.collection('users').updateOne({ _id: student._id }, { $push: { roles: { role: 'student', status: 'approved' } } as never });

    await seedCommerce(t.app);
    await seedCommerce(t.app);

    const wallet = t.app.get(WalletService);
    expect(await wallet.balance(student._id)).toBe(1_510_000);
    expect(await wallet.balance(coach._id)).toBe(3_190_000);
    expect(await t.mongo.collection('withdrawals').countDocuments({ status: 'pending' })).toBe(1);
    expect(await t.mongo.collection('products').countDocuments({ active: true })).toBeGreaterThanOrEqual(6);
    expect(await t.mongo.collection('posts').countDocuments({ published: true })).toBeGreaterThanOrEqual(3);
  });

  it('gives the approved seller persona three products of their own, once', async () => {
    const seller = await createUser(t, '09120000028');
    await t.mongo.collection('users').updateOne({ _id: seller._id }, { $push: { roles: { role: 'seller', status: 'approved' } } as never });
    await seedCommerce(t.app);
    await seedCommerce(t.app);
    expect(await t.mongo.collection('products').countDocuments({ sellerId: seller._id })).toBe(3);
    expect(await t.mongo.collection('products').countDocuments({ sellerId: { $exists: false } })).toBeGreaterThanOrEqual(6);
  });

  it('skips wallet data when the personas are missing', async () => {
    await seedCommerce(t.app);
    expect(await t.mongo.collection('wallet_entries').countDocuments({})).toBe(0);
    expect(await t.mongo.collection('products').countDocuments({})).toBeGreaterThan(0);
  });
});
