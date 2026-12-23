import { Types } from 'mongoose';
import { createTestApp, TestApp } from './test-app.js';
import { makeCoach, makeStudent } from './training-helpers.js';
import { adminLogin, auth, createUser, login } from './helpers.js';
import { WalletService } from '../src/wallet/wallet.service.js';
import { CoachShareService, allocate } from '../src/coach-share/coach-share.module.js';

describe('revenue shares (business owner and other beneficiaries)', () => {
  let t: TestApp;
  let admin: string;
  beforeAll(async () => { t = await createTestApp(); });
  afterAll(async () => { await t.close(); });
  beforeEach(async () => {
    await t.reset();
    admin = (await adminLogin(t)).token;
  });

  const on = (mode: 'percent' | 'fixed', value: number) => ({ enabled: true, mode, value });
  const coachRules = (body: unknown) => t.http().patch('/api/v1/admin/settings').set(auth(admin)).send({ coachShare: body });
  const create = (over: Record<string, unknown> = {}) =>
    t.http().post('/api/v1/admin/revenue-shares').set(auth(admin)).send({ name: 'مالک سکو', kind: 'business_owner', mobile: '09121700001', active: true, rules: {}, ...over });
  const history = async (id: string) => (await t.app.get(WalletService).history(id, 1, 20)).items;
  const purchase = (payerId: string, refId: string, amount = 1_000_000, kind: 'shop_order' | 'club_fee' = 'shop_order') =>
    t.app.get(CoachShareService).onPurchase({ kind, payerId: new Types.ObjectId(payerId), refId, refType: 'order', title: 'سفارش ۱۰۰۱ فروشگاه', amount });

  it('allocate keeps the total within the purchase, scaling proportionally', () => {
    expect(allocate(1_000, [{ key: 'a', raw: 300 }, { key: 'b', raw: 200 }])).toEqual({ a: 300, b: 200 });
    expect(allocate(1_000, [{ key: 'a', raw: 900 }, { key: 'b', raw: 600 }])).toEqual({ a: 600, b: 400 });
    expect(Object.values(allocate(10, [{ key: 'a', raw: 7 }, { key: 'b', raw: 7 }, { key: 'c', raw: 7 }])).reduce((x, y) => x + y, 0)).toBeLessThanOrEqual(10);
  });

  it('is super-admin only; managing never touches wallets', async () => {
    await createUser(t, '09121700099');
    const other = (await login(t, '09121700099')).token;
    await t.http().get('/api/v1/admin/revenue-shares').set(auth(other)).expect(403);
    await t.http().post('/api/v1/admin/revenue-shares').set(auth(other)).send({}).expect(403);
    await t.http().get('/api/v1/admin/revenue-shares').expect(401);
  });

  it('creates, lists (with the wallet owner and balance), edits, disables and deletes a beneficiary', async () => {
    await createUser(t, '09121700001');
    await create({ mobile: '09121700555' }).expect(404); // unknown wallet owner
    await create({ name: 'x' }).expect(400);
    const c = await create({ rules: { shop_order: on('percent', 5) } }).expect(201);
    expect(c.body).toMatchObject({ name: 'مالک سکو', kind: 'business_owner', active: true, balance: 0, user: { mobile: '09121700001' }, rules: { shop_order: on('percent', 5) } });
    const list = await t.http().get('/api/v1/admin/revenue-shares').set(auth(admin)).expect(200);
    expect(list.body.items).toHaveLength(1);
    const id = c.body.id as string;
    const e = await t.http().patch(`/api/v1/admin/revenue-shares/${id}`).set(auth(admin)).send({ name: 'مالک', kind: 'business_owner', mobile: '09121700001', active: false, rules: { club_fee: on('fixed', 4_000) } }).expect(200);
    expect(e.body).toMatchObject({ name: 'مالک', active: false, rules: { club_fee: on('fixed', 4_000) } });
    await t.http().patch(`/api/v1/admin/revenue-shares/${new Types.ObjectId()}`).set(auth(admin)).send({ name: 'مالک', kind: 'other', mobile: '09121700001', active: true, rules: {} }).expect(404);
    await t.http().delete(`/api/v1/admin/revenue-shares/${id}`).set(auth(admin)).expect(200);
    expect((await t.http().get('/api/v1/admin/revenue-shares').set(auth(admin))).body.items).toHaveLength(0);
  });

  it('rejects percent totals above 100 across the coach rule and beneficiaries (both directions)', async () => {
    await createUser(t, '09121700001');
    await createUser(t, '09121700002');
    await coachRules({ shop_order: on('percent', 60) }).expect(200);
    await create({ rules: { shop_order: on('percent', 50) } }).expect(400);
    const a = await create({ rules: { shop_order: on('percent', 30) } }).expect(201);
    await create({ name: 'بنیاد', kind: 'other', mobile: '09121700002', rules: { shop_order: on('percent', 11) } }).expect(400);
    // a disabled beneficiary does not count; fixed amounts do not count towards the percent total
    await create({ name: 'بنیاد', kind: 'other', mobile: '09121700002', active: false, rules: { shop_order: on('percent', 90) } }).expect(201);
    await create({ name: 'بنیاد ۲', kind: 'other', mobile: '09121700002', rules: { shop_order: on('fixed', 9_000) } }).expect(201);
    // raising the coach rule past the room left is refused too
    await coachRules({ shop_order: on('percent', 80) }).expect(400);
    // re-enabling the 90% beneficiary is refused
    const off = (await t.http().get('/api/v1/admin/revenue-shares').set(auth(admin))).body.items.find((i: { active: boolean }) => !i.active);
    await t.http().patch(`/api/v1/admin/revenue-shares/${off.id}`).set(auth(admin)).send({ name: 'بنیاد', kind: 'other', mobile: '09121700002', active: true, rules: off.rules }).expect(400);
    // editing a beneficiary's own rule works within the room
    await t.http().patch(`/api/v1/admin/revenue-shares/${a.body.id}`).set(auth(admin)).send({ name: 'مالک سکو', kind: 'business_owner', mobile: '09121700001', active: true, rules: { shop_order: on('percent', 40) } }).expect(200);
  });

  it('credits the beneficiary a descriptive revenue_share line, once per purchase, only while enabled', async () => {
    const owner = await createUser(t, '09121700001');
    const buyer = await createUser(t, '09121700010');
    const b = await create({ rules: { shop_order: on('percent', 5) } }).expect(201);
    expect(await purchase(String(buyer.id), 'o1')).toBe(0);
    const e1 = await history(String(owner.id));
    expect(e1).toHaveLength(1);
    expect(e1[0]).toMatchObject({ kind: 'revenue_share', amount: 50_000, refType: 'order', refId: 'o1' });
    expect(e1[0]!.description).toContain('سفارش ۱۰۰۱ فروشگاه');
    expect(e1[0]!.description).toContain('مالک سکو');
    await purchase(String(buyer.id), 'o1'); // replay
    expect(await t.app.get(WalletService).balance(String(owner.id))).toBe(50_000);
    // a different kind has no rule → nothing; a disabled beneficiary → nothing
    await purchase(String(buyer.id), 'm1', 1_000_000, 'club_fee');
    expect(await t.app.get(WalletService).balance(String(owner.id))).toBe(50_000);
    await t.http().patch(`/api/v1/admin/revenue-shares/${b.body.id}`).set(auth(admin)).send({ name: 'مالک سکو', kind: 'business_owner', mobile: '09121700001', active: false, rules: b.body.rules }).expect(200);
    await purchase(String(buyer.id), 'o2');
    expect(await t.app.get(WalletService).balance(String(owner.id))).toBe(50_000);
    // the wallet shows up in the read-only admin wallet list
    const wallets = await t.http().get('/api/v1/admin/wallets').set(auth(admin)).expect(200);
    expect(wallets.body.items.some((w: { mobile: string; balance: number }) => w.mobile === '09121700001' && w.balance === 50_000)).toBe(true);
    const led = await t.http().get('/api/v1/admin/wallet-transactions?kind=revenue_share').set(auth(admin)).expect(200);
    expect(led.body.items).toHaveLength(1);
  });

  it('pays the coach and beneficiaries together, clamping proportionally when fixed amounts exceed the purchase', async () => {
    const coach = await makeCoach(t, '09121700021', '4318');
    const stu = await makeStudent(t, '09121700031', coach.id);
    await t.mongo.collection('coach_links').updateMany({}, { $set: { createdAt: new Date(Date.now() - 8 * 86_400_000) } });
    const owner = await createUser(t, '09121700001');
    const org = await createUser(t, '09121700002');
    const judges = (clubJudgesPercent: number) => t.http().patch('/api/v1/admin/settings').set(auth(admin)).send({ revenue: { clubJudgesPercent } }).expect(200);
    await judges(0);
    await coachRules({ club_fee: on('percent', 20) }).expect(200);
    await create({ rules: { club_fee: on('percent', 10) } }).expect(201);
    await create({ name: 'بنیاد', kind: 'other', mobile: '09121700002', rules: { club_fee: on('fixed', 50_000) } }).expect(201);
    expect(await purchase(stu.id, 'm1', 100_000, 'club_fee')).toBe(1);
    expect((await history(coach.id))[0]).toMatchObject({ kind: 'coach_share', amount: 20_000 });
    expect((await history(String(owner.id)))[0]).toMatchObject({ kind: 'revenue_share', amount: 10_000 });
    expect((await history(String(org.id)))[0]).toMatchObject({ kind: 'revenue_share', amount: 50_000 });

    // fixed amounts above the base: 20 + 50 000 + 10% of 40 000 = 4 000 → total raw 54 000 > 40 000 → scaled down
    // and the judges' 30% (12 000) is never shared out: at most 28 000 is left.
    await judges(30);
    await purchase(stu.id, 'm2', 40_000, 'club_fee');
    const got = [
      (await history(coach.id))[0]!.amount,
      (await history(String(owner.id)))[0]!.amount,
      (await history(String(org.id)))[0]!.amount,
    ];
    expect(got.reduce((a, b) => a + b, 0)).toBeLessThanOrEqual(28_000);
    expect(got[2]).toBeGreaterThan(got[1]!); // proportions preserved (fixed 50k vs 4k)
  }, 120_000);

  it('without any coach the beneficiaries are still paid, and the coach part is not counted in the clamp', async () => {
    const owner = await createUser(t, '09121700001');
    const buyer = await createUser(t, '09121700010');
    await coachRules({ shop_order: on('fixed', 900) }).expect(200);
    await create({ rules: { shop_order: on('fixed', 800) } }).expect(201);
    await purchase(String(buyer.id), 'o1', 1_000);
    expect((await history(String(owner.id)))[0]!.amount).toBe(800);
  });

  it('the coachShare settings shape stays backward compatible', async () => {
    const d = await t.http().get('/api/v1/admin/settings').set(auth(admin)).expect(200);
    expect(d.body.coachShare.club_fee).toMatchObject({ enabled: true, mode: 'percent' });
  });
});
