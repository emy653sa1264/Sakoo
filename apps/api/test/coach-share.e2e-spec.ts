import { Types } from 'mongoose';
import { createTestApp, TestApp } from './test-app.js';
import { makeCoach, makeStudent, makeParent, auth } from './training-helpers.js';
import { adminLogin } from './helpers.js';
import { WalletService } from '../src/wallet/wallet.service.js';
import { shareOf } from '@seko/shared';
import { CoachShareService, platformKept, splitEqually } from '../src/coach-share/coach-share.module.js';

describe('coach revenue share', () => {
  let t: TestApp;
  let admin: string;
  beforeAll(async () => { t = await createTestApp(); });
  afterAll(async () => { await t.close(); });
  beforeEach(async () => {
    await t.reset();
    admin = (await adminLogin(t)).token;
  });

  const rules = (body: unknown) => t.http().patch('/api/v1/admin/settings').set(auth(admin)).send({ coachShare: body });
  const history = async (id: string) => (await t.app.get(WalletService).history(id, 1, 20)).items;

  it('pure helpers: percent floors, fixed is capped, remainder goes to the first coaches', () => {
    expect(shareOf({ enabled: true, mode: 'percent', value: 10 }, 1_005)).toBe(100);
    expect(shareOf({ enabled: true, mode: 'fixed', value: 5_000 }, 3_000)).toBe(3_000);
    expect(shareOf({ enabled: false, mode: 'percent', value: 10 }, 1_000)).toBe(0);
    expect(splitEqually(10, 3)).toEqual([4, 3, 3]);
    expect(
      platformKept([
        { subtotal: 1_000, status: 'delivered' }, // SEKO's own part: all of it
        { subtotal: 2_000, status: 'delivered', sellerId: 's', payout: 1_800 }, // seller part: only the 200 commission
        { subtotal: 5_000, status: 'cancelled' }, // refunded: nothing
      ]),
    ).toBe(1_200);
  });

  it('validates and saves rules (super-admin only), disabled by default', async () => {
    const d = await t.http().get('/api/v1/admin/settings').set(auth(admin)).expect(200);
    expect(d.body.coachShare.shop_order).toMatchObject({ enabled: true, mode: 'percent', value: 10 });
    await rules({ shop_order: { enabled: true, mode: 'percent', value: 150 } }).expect(400);
    await rules({ shop_order: { enabled: true, mode: 'fixed', value: 0 } }).expect(400);
    await rules({ nope: { enabled: true, mode: 'fixed', value: 5 } }).expect(400);
    const ok = await rules({ club_fee: { enabled: true, mode: 'fixed', value: 20_000 } }).expect(200);
    expect(ok.body.coachShare.club_fee).toEqual({ enabled: true, mode: 'fixed', value: 20_000 });
    expect(ok.body.coachShare.shop_order.enabled).toBe(true);
    expect(d.body.coachShare.club_fee).toMatchObject({ enabled: true, value: 10 });
  });

  it('credits every coach of the buyer (student or parent), once, with a descriptive ledger line', async () => {
    const c1 = await makeCoach(t, '09121600001', '4318');
    const c2 = await makeCoach(t, '09121600002', '5318', 'مهدی', 'کریمی');
    const sara = await makeStudent(t, '09121600011', c1.id);
    await t.mongo.collection('coach_links').insertOne({
      studentId: new Types.ObjectId(sara.id), coachId: new Types.ObjectId(c2.id), status: 'active', source: 'student', createdAt: new Date(Date.now() - 8 * 86_400_000),
    });
    const parent = await makeParent(t, '09121600021');
    await t.mongo.collection('parent_links').insertOne({ parentId: new Types.ObjectId(parent.id), studentId: new Types.ObjectId(sara.id), createdAt: new Date() });
    await t.mongo.collection('coach_links').updateMany({}, { $set: { createdAt: new Date(Date.now() - 8 * 86_400_000) } });
    const svc = t.app.get(CoachShareService);
    const purchase = (payerId: string, refId: string) =>
      svc.onPurchase({ kind: 'club_fee', payerId: new Types.ObjectId(payerId), refId, refType: 'order', title: 'سفارش ۱۰۰۱ فروشگاه', amount: 1_000_010 });

    await rules({ club_fee: { enabled: false, mode: 'percent', value: 10 } }).expect(200);
    expect(await purchase(sara.id, 'o1')).toBe(0); // rule disabled → nothing
    await rules({ club_fee: { enabled: true, mode: 'percent', value: 10 } }).expect(200);

    expect(await purchase(sara.id, 'o1')).toBe(2);
    expect(await purchase(sara.id, 'o1')).toBe(2); // replay is idempotent
    const [e1] = await history(c1.id);
    const [e2] = await history(c2.id);
    expect(e1).toMatchObject({ kind: 'coach_share', amount: 50_001, refType: 'order', refId: 'o1' });
    expect(e2).toMatchObject({ kind: 'coach_share', amount: 50_000 });
    expect(e1!.description).toContain('سفارش ۱۰۰۱ فروشگاه');
    expect(await t.app.get(WalletService).balance(c1.id)).toBe(50_001);

    // a parent's purchase pays their child's coaches too
    expect(await purchase(parent.id, 'o2')).toBe(2);
    expect(await t.app.get(WalletService).balance(c2.id)).toBe(100_000);
    // a fresh link (< 7 days) earns nothing yet
    const fresh = await makeStudent(t, '09121600041', c1.id);
    expect(await purchase(fresh.id, 'o4')).toBe(0);
    // an old invitation accepted today is a fresh link too
    const invited = await makeStudent(t, '09121600051', c1.id);
    await t.mongo.collection('coach_links').updateOne({ studentId: new Types.ObjectId(invited.id) }, { $set: { createdAt: new Date(Date.now() - 30 * 86_400_000) }, $unset: { activatedAt: 1 } });
    await t.mongo.collection('coach_links').updateOne({ studentId: new Types.ObjectId(invited.id) }, { $set: { activatedAt: new Date() } });
    expect(await purchase(invited.id, 'o5')).toBe(0);
    // a buyer with no coaches pays nobody
    const loner = await makeStudent(t, '09121600031', c1.id);
    await t.mongo.collection('coach_links').deleteMany({ studentId: new Types.ObjectId(loner.id) });
    expect(await purchase(loner.id, 'o3')).toBe(0);
  }, 120_000);

  it('a shop order pays only the coach whose link was used: percent of the full price, capped by what SEKO keeps', async () => {
    const c1 = await makeCoach(t, '09121600001', '4318');
    const c2 = await makeCoach(t, '09121600002', '5318', 'مهدی', 'کریمی');
    const sara = await makeStudent(t, '09121600011', c1.id);
    await t.mongo.collection('coach_links').updateMany({}, { $set: { createdAt: new Date(Date.now() - 8 * 86_400_000) }, $unset: { activatedAt: 1 } });
    const svc = t.app.get(CoachShareService);
    const buy = (refId: string, kept: number, referrer?: string) =>
      svc.onPurchase({
        kind: 'shop_order', payerId: new Types.ObjectId(sara.id), refId, refType: 'order', title: 'سفارش',
        amount: kept, gross: 1_000_000, ...(referrer ? { referrerId: new Types.ObjectId(referrer) } : {}),
      });
    expect(await buy('direct', 1_000_000)).toBe(0);
    expect(await buy('stranger', 1_000_000, c2.id)).toBe(0); // not their student
    expect(await buy('own', 1_000_000, c1.id)).toBe(1);
    expect(await t.app.get(WalletService).balance(c1.id)).toBe(100_000);
    expect(await buy('thin', 50_000, c1.id)).toBe(1); // SEKO keeps only 5%
    expect(await t.app.get(WalletService).balance(c1.id)).toBe(150_000);
  }, 120_000);
});
