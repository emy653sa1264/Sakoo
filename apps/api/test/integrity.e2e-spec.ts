import { createTestApp, TestApp } from './test-app.js';
import { adminLogin, auth, newUser } from './helpers.js';
import { IntegrityService } from '../src/settings/integrity.service.js';

describe('startup integrity check (settings defaults and indexes)', () => {
  let t: TestApp;
  beforeAll(async () => { t = await createTestApp(); });
  afterAll(async () => { await t.close(); });
  beforeEach(async () => { await t.reset(); });

  const doc = () => t.mongo.collection('settings').findOne({ key: 'platform' });

  it('adds missing defaults to an old settings document and keeps admin-set values', async () => {
    await t.mongo.collection('settings').insertOne({ key: 'platform', value: { platformFeePercent: 7, spaces: { holdMinutes: 30 } }, updatedAt: new Date('2020-01-01') });
    const r = await t.app.get(IntegrityService).run();
    expect(r.settingsAdded).toEqual(expect.arrayContaining(['spaces.commissionPercent', 'spaces.freeCancelHours', 'features.competitions']));
    expect(r.settingsAdded).not.toContain('spaces.holdMinutes');
    expect(r.settingsAdded).not.toContain('platformFeePercent');
    const d = (await doc())!;
    expect(d.value).toMatchObject({ platformFeePercent: 7, spaces: { holdMinutes: 30, commissionPercent: 10, commissionBasis: 'final_price', ownerConfirmation: false }, features: { competitions: false } });
  });

  it('creates the document when there is none, and a second run is a no-op', async () => {
    await t.mongo.collection('settings').deleteMany({});
    const svc = t.app.get(IntegrityService);
    const first = await svc.run();
    expect(first.settingsAdded.length).toBeGreaterThan(5);
    const snapshot = JSON.stringify(await doc());
    const second = await svc.run();
    expect(second.settingsAdded).toEqual([]);
    expect(second.collectionsChecked).toBe(first.collectionsChecked);
    expect(JSON.stringify(await doc())).toBe(snapshot);
    expect(await t.mongo.collection('settings').countDocuments({ key: 'platform' })).toBe(1);
  });

  it('concurrent runs leave one settings document', async () => {
    await t.mongo.collection('settings').deleteMany({});
    const svc = t.app.get(IntegrityService);
    await Promise.all([svc.run(), svc.run(), svc.run()]);
    expect(await t.mongo.collection('settings').countDocuments({ key: 'platform' })).toBe(1);
  });

  it('keeps the unique indexes the marketplace money rules rely on', async () => {
    await t.app.get(IntegrityService).run();
    const unique = async (c: string) => (await t.mongo.collection(c).indexes()).filter((i) => i.unique).map((i) => Object.keys(i.key).join(','));
    expect(await unique('space_earnings')).toContain('bookingId');
    expect((await unique('booking_slots')).length).toBeGreaterThanOrEqual(1);
    expect(await unique('coupons')).toContain('code');
    expect(await unique('coupon_redemptions')).toContain('bookingId');
    expect(await unique('wallet_entries')).toContain('idempotencyKey');
  });

  it('pre-marketplace data is unaffected: users, wallet and the admin settings API still work', async () => {
    const before = await t.mongo.collection('users').countDocuments({});
    await t.app.get(IntegrityService).run();
    expect(await t.mongo.collection('users').countDocuments({})).toBe(before);
    const admin = (await adminLogin(t)).token;
    const s = await t.http().get('/api/v1/admin/settings').set(auth(admin)).expect(200);
    expect(s.body.spaces).toMatchObject({ holdMinutes: 15 });
    const token = await newUser(t, '09123334444');
    await t.http().get('/api/v1/wallet').set(auth(token)).expect(200);
  });
});
