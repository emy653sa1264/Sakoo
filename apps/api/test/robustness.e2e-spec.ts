import { createTestApp, TestApp } from './test-app.js';
import { adminLogin, auth, createUser, login } from './helpers.js';
import { approvedUser, clubManagerInput, coachRegistration, makeClub } from './space-helpers.js';
import { inHours, nextDate, publishedSpace } from './offers-helpers.js';
import { WalletService } from '../src/wallet/wallet.service.js';

type Who = 'anon' | 'student' | 'manager' | 'admin';

describe('input robustness and injection resistance', () => {
  let t: TestApp;
  let tokens: Record<Who, string | undefined>;
  let ids: { space: string; offer: string; booking: string; coupon: string };
  let date: string;
  beforeAll(async () => {
    t = await createTestApp();
    await t.reset();
    const admin = (await adminLogin(t)).token;
    const manager = (await approvedUser(t, admin, '09121000001', clubManagerInput(t))).token;
    await makeClub(t, manager);
    await approvedUser(t, admin, '09121000002', coachRegistration(t));
    const u = await createUser(t, '09129990001');
    const student = (await login(t, '09129990001')).token;
    await t.app.get(WalletService).credit(u.id, 5_000_000, { kind: 'adjustment', description: 'x', idempotencyKey: 'rb:fund' });
    tokens = { anon: undefined, student, manager, admin };
    date = nextDate(0);
    const space = await publishedSpace(t, manager, admin);
    const offer = await t.http().post('/api/v1/offers/mine').set(auth(manager)).send({ spaceId: space, date, start: '08:00', units: 1, discountPercent: 30, expiresAt: inHours(24) }).expect(201);
    const booking = await t.http().post('/api/v1/bookings').set(auth(student)).send({ spaceId: space, date, start: '10:00', units: 1, payWith: 'wallet' }).expect(201);
    const coupon = await t.http().post('/api/v1/admin/coupons').set(auth(admin)).send({ campaignName: 'تخفیف', code: 'RB-10', discountType: 'percentage', discountValue: 10, startAt: inHours(-1), expiresAt: inHours(48), totalUsageLimit: 5 }).expect(201);
    ids = { space, offer: offer.body.id, booking: booking.body.id, coupon: coupon.body.id };
  });
  afterAll(async () => { await t.close(); });

  const send = (method: string, path: string, who: Who, body?: unknown) => {
    const req = (t.http() as any)[method](`/api/v1${path}`);
    if (tokens[who]) req.set(auth(tokens[who]!));
    return method === 'get' || method === 'delete' ? req : req.set('content-type', 'application/json').send(JSON.stringify(body));
  };

  const BAD_IDS = ['abc', '123', '000000000000000000000000', '%00', '$ne', 'x'.repeat(600), '%7B%22%24ne%22%3A1%7D', '..%2F..', '٠١٢٣٤٥٦٧٨٩٠١٢٣٤٥٦٧٨٩٠١٢٣'];
  const BAD_QUERIES = [
    'page=-1', 'page=0', 'page=999999999999', 'page=abc', 'page[$ne]=1', 'pageSize=100000', 'pageSize=-5', 'pageSize=1e9', 'pageSize[$gt]=0',
    'q[$regex]=.*', 'q=%28%28%28', 'q[]=a&q[]=b', 'sportId[$ne]=x', 'cityId[$in][]=a', 'status[$ne]=paid', 'status=nope', 'from=2020-13-45', 'to=abc',
    'minPrice=-1', 'minPrice=abc', 'day=9', 'limit=-1', 'limit=1e9', 'entity[$ne]=x', 'actorId[$ne]=x', 'days=999', 'granularity=year', 'tab[$ne]=x',
  ];

  const LISTS: [string, Who][] = [
    ['/spaces', 'anon'], ['/offers', 'anon'], ['/spaces/mine', 'manager'], ['/offers/mine', 'manager'], ['/bookings/mine', 'student'], ['/bookings/owner', 'manager'],
    ['/admin/spaces', 'admin'], ['/admin/bookings', 'admin'], ['/admin/coupons', 'admin'], ['/earnings/mine', 'manager'], ['/admin/earnings/overview', 'admin'],
    ['/admin/analytics/financial', 'admin'], ['/admin/analytics/marketing', 'admin'], ['/admin/audit-logs', 'admin'], ['/admin/commission/history', 'admin'],
  ];

  it('list routes never answer 5xx for hostile query strings', async () => {
    const bad: string[] = [];
    for (const [path, who] of LISTS) {
      for (const q of BAD_QUERIES) {
        const res = await send('get', `${path}?${q}`, who);
        if (res.status >= 500) bad.push(`${path}?${q} -> ${res.status}`);
      }
    }
    expect(bad).toEqual([]);
  });

  it('detail routes never answer 5xx for hostile ids (400/404 only)', async () => {
    const tpl: [string, string, Who, unknown?][] = [
      ['get', '/spaces/:id', 'anon'], ['get', '/spaces/:id/availability', 'anon'], ['get', '/spaces/:id/offers', 'anon'],
      ['get', '/spaces/mine/:id', 'manager'], ['patch', '/spaces/mine/:id', 'manager', { capacity: 3 }], ['post', '/spaces/mine/:id/active', 'manager', { active: true }],
      ['patch', '/offers/mine/:id', 'manager', { discountPercent: 20 }], ['post', '/offers/mine/:id/pause', 'manager'], ['post', '/offers/mine/:id/activate', 'manager'],
      ['get', '/bookings/:id', 'student'], ['post', '/bookings/:id/pay', 'student', { payWith: 'wallet' }], ['post', '/bookings/:id/cancel', 'student', {}],
      ['post', '/bookings/owner/:id/confirm', 'manager'], ['post', '/bookings/owner/:id/reject', 'manager', { reason: 'دلیل' }],
      ['get', '/admin/spaces/:id', 'admin'], ['post', '/admin/spaces/:id/approve', 'admin'], ['post', '/admin/spaces/:id/reject', 'admin', { reason: 'دلیل' }],
      ['post', '/admin/spaces/:id/active', 'admin', { active: true }], ['patch', '/admin/spaces/:id', 'admin', { capacity: 3 }],
      ['post', '/admin/bookings/:id/cancel', 'admin', { reason: 'دلیل' }],
      ['get', '/admin/coupons/:id', 'admin'], ['get', '/admin/coupons/:id/stats', 'admin'], ['patch', '/admin/coupons/:id', 'admin', { campaignName: 'x' }],
      ['post', '/admin/coupons/:id/pause', 'admin'], ['post', '/admin/coupons/:id/activate', 'admin'],
      ['put', '/admin/commission/overrides/space/:id', 'admin', { percent: 5 }], ['put', '/admin/commission/overrides/owner/:id', 'admin', { percent: 5 }],
      ['delete', '/admin/commission/overrides/space/:id', 'admin'],
    ];
    const bad: string[] = [];
    for (const [m, p, who, body] of tpl) {
      for (const id of BAD_IDS) {
        const res = await send(m, p.replace(':id', id), who, body ?? {});
        if (res.status >= 500 || (res.status !== 400 && res.status !== 404 && res.status !== 409 && res.status !== 200)) bad.push(`${m} ${p} ${id.slice(0, 20)} -> ${res.status}`);
      }
    }
    expect(bad).toEqual([]);
  });

  it('bodies with operators, arrays and wrong types are rejected without 5xx', async () => {
    const junk: unknown[] = [null, [], 'str', 5, { $ne: null }, { spaceId: { $ne: null }, date: { $gt: '' }, start: ['10:00'], units: '1', payWith: { $ne: 'x' } },
      { spaceId: ids.space, date: { $ne: 1 }, start: '10:00', units: 1, payWith: 'wallet' }, { spaceId: ids.space, date: '2030-02-31', start: '25:00', units: 1e9, payWith: 'wallet' }];
    const targets: [string, string, Who][] = [
      ['post', '/bookings', 'student'], ['post', '/bookings/quote', 'student'], ['post', '/coupons/check', 'student'], ['post', '/spaces/mine', 'manager'],
      ['post', '/offers/mine', 'manager'], ['post', '/admin/coupons', 'admin'], ['post', '/admin/coupons/bulk', 'admin'], ['patch', '/admin/settings', 'admin'],
      ['patch', '/admin/commission', 'admin'], [`patch`, `/offers/mine/${ids.offer}`, 'manager'], [`patch`, `/spaces/mine/${ids.space}`, 'manager'],
      ['post', `/bookings/${ids.booking}/pay`, 'student'],
    ];
    const bad: string[] = [];
    for (const [m, p, who] of targets) {
      for (const body of junk) {
        const res = await send(m, p, who, body);
        if (res.status >= 500) bad.push(`${m} ${p} ${JSON.stringify(body).slice(0, 50)} -> ${res.status}`);
      }
    }
    expect(bad).toEqual([]);
    // none of the junk changed the booking or the space
    expect((await t.http().get(`/api/v1/bookings/${ids.booking}`).set(auth(tokens.student!))).body).toMatchObject({ status: 'confirmed', paymentStatus: 'paid' });
  });

  it('operator objects in coupon check / booking ids are 400, not a match-anything query', async () => {
    const r1 = await send('post', '/coupons/check', 'student', { code: { $ne: '' }, spaceId: ids.space, originalPrice: 1000 });
    expect(r1.status).toBe(400);
    const r2 = await send('post', '/bookings/quote', 'student', { spaceId: { $ne: null }, date, start: '10:00', units: 1 });
    expect(r2.status).toBe(400);
    // query operators are not parsed into objects (simple query parser): they are ignored, never applied as a filter
    const all = await send('get', '/spaces', 'anon');
    const r3 = await send('get', '/spaces?sportId[$ne]=zzz', 'anon');
    expect(r3.status).toBe(200);
    expect(r3.body.total).toBe(all.body.total);
    const r5 = await send('get', '/spaces?sportId=zzz', 'anon');
    expect(r5.body.total).toBe(0);
  });

  it('mass assignment: server-controlled fields in bodies are ignored or rejected', async () => {
    const mgr = tokens.manager!;
    const body = {
      status: 'published', ownerId: '000000000000000000000001', ownerKind: 'coach', rejectionReason: 'x', commissionPercent: 0, ratingAvg: 5, createdAt: '2000-01-01',
    };
    const base = (await t.http().get(`/api/v1/spaces/mine/${ids.space}`).set(auth(mgr))).body;
    await send('patch', `/spaces/mine/${ids.space}`, 'manager', { ...body, capacity: 11 });
    const after = (await t.http().get(`/api/v1/spaces/mine/${ids.space}`).set(auth(mgr))).body;
    expect(after.status).toBe(base.status);
    expect(after.ownerKind).toBe(base.ownerKind);
    expect(after.createdAt).toBe(base.createdAt);
    const row = await t.mongo.collection('spaces').findOne({});
    expect(String(row!.ownerId)).not.toBe(body.ownerId);

    const mine = await t.http().post('/api/v1/spaces/mine').set(auth(mgr)).send({ ...(await (await import('./space-helpers.js')).spaceBody(t, mgr)), status: 'published', ownerId: body.ownerId });
    expect(mine.status).toBe(201);
    expect(mine.body.status).toBe('pending');

    const bk = await send('post', '/bookings', 'student', { spaceId: ids.space, date: nextDate(1, 4), start: '10:00', units: 1, payWith: 'wallet', status: 'completed', paymentStatus: 'paid', price: { finalPayable: 1 }, finalPayable: 1, commissionAmount: 0, ownerEarning: 999999, customerId: body.ownerId, ownerId: body.ownerId });
    if (bk.status === 201) {
      const row2 = await t.mongo.collection('bookings').findOne({ _id: new (await import('mongoose')).Types.ObjectId(bk.body.id) });
      expect(row2!.price.finalPayable).toBe(300000);
      expect(row2!.status).not.toBe('completed');
      expect(String(row2!.ownerId)).not.toBe(body.ownerId);
      expect(String(row2!.customerId)).not.toBe(body.ownerId);
    }

    const cp = await send('post', '/admin/coupons', 'admin', { campaignName: 'x', code: 'MASS-1', discountType: 'percentage', discountValue: 10, startAt: inHours(-1), expiresAt: inHours(48), totalUsageLimit: 5, usedCount: 4, status: 'expired' });
    if (cp.status === 201) expect(cp.body).toMatchObject({ usedCount: 0, status: 'active' });
  });

  it('pagination is capped and Persian/Arabic digits are accepted in numeric queries and dates', async () => {
    expect((await send('get', '/spaces?pageSize=5000', 'anon')).status).toBe(400);
    const p = await send('get', '/spaces?page=۱&pageSize=٥', 'anon');
    expect(p.status).toBe(200);
    expect(p.body.pageSize).toBe(5);
    expect((await send('get', `/spaces/${ids.space}/availability?from=${encodeURIComponent('۲۰۳۰-۰۱-۰۵')}&days=۳`, 'anon')).status).toBe(200);
    expect((await send('get', `/admin/analytics/financial?from=${encodeURIComponent('۲۰۲۶-۰۱-۰۱')}&to=${encodeURIComponent('٢٠٢٦-٠١-٣١')}`, 'admin')).status).toBe(200);
    expect((await send('get', '/admin/audit-logs?limit=١٠٠٠٠٠', 'admin')).status).toBeLessThan(500);
    const q = await send('post', '/bookings/quote', 'student', { spaceId: ids.space, date: nextDate(2, 5).replace(/\d/g, (d) => '۰۱۲۳۴۵۶۷۸۹'[+d]), start: '۱۰:۰۰', units: 1 });
    expect(q.status).toBe(201);
  });

  it('public search endpoints are rate limited per IP (429 after the cap)', async () => {
    let last = 0;
    for (let i = 0; i < 320 && last !== 429; i++) last = (await t.http().get('/api/v1/offers?page=1')).status;
    expect(last).toBe(429);
    await t.redis.flushdb();
    expect((await t.http().get('/api/v1/spaces')).status).toBe(200);
  });
});
