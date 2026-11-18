import { createTestApp, TestApp } from './test-app.js';
import { adminLogin, auth, createUser, login } from './helpers.js';
import { approvedUser, clubManagerInput, coachRegistration, makeClub } from './space-helpers.js';
import { inHours, nextDate, publishedSpace } from './offers-helpers.js';
import { WalletService } from '../src/wallet/wallet.service.js';

type Who = 'anon' | 'student' | 'coach' | 'manager' | 'admin';
type Method = 'get' | 'post' | 'patch' | 'put' | 'delete';
interface Ctx { spaceId: string; offerId: string; bookingId: string; couponId: string }
interface Route { m: Method; p: (c: Ctx) => string; allow: Who[]; body?: (c: Ctx) => object }

const ADMIN: Who[] = ['admin'];
const OWNER: Who[] = ['coach', 'manager'];
const OWN: Who[] = OWNER; // role-allowed; only the owner (manager) passes the ownership check
const MINE: Who[] = ['student', 'coach', 'manager', 'admin']; // reachable by any signed-in user; only the booking's customer finds it
const CUSTOMER: Who[] = ['student', 'coach', 'manager'];
const r = (m: Method, p: string | ((c: Ctx) => string), allow: Who[], body?: (c: Ctx) => object): Route => ({ m, p: typeof p === 'string' ? () => p : p, allow, body });

/** Every route added by marketplace phases 1-7 with the (signed-in) roles allowed to call it. */
const ROUTES: Route[] = [
  r('get', '/spaces/mine', OWNER), r('post', '/spaces/mine', OWNER, () => ({})),
  r('get', (c) => `/spaces/mine/${c.spaceId}`, OWN), r('patch', (c) => `/spaces/mine/${c.spaceId}`, OWN, () => ({ capacity: 9 })),
  r('post', (c) => `/spaces/mine/${c.spaceId}/active`, OWN, () => ({ active: true })),
  r('get', '/admin/spaces', ADMIN), r('get', (c) => `/admin/spaces/${c.spaceId}`, ADMIN),
  r('post', (c) => `/admin/spaces/${c.spaceId}/approve`, ADMIN), r('post', (c) => `/admin/spaces/${c.spaceId}/reject`, ADMIN, () => ({ reason: 'دلیل' })),
  r('post', (c) => `/admin/spaces/${c.spaceId}/active`, ADMIN, () => ({ active: false })), r('patch', (c) => `/admin/spaces/${c.spaceId}`, ADMIN, () => ({ capacity: 9 })),
  r('get', '/offers/mine', OWNER), r('post', '/offers/mine', OWNER, () => ({})),
  r('patch', (c) => `/offers/mine/${c.offerId}`, OWN, () => ({ discountPercent: 20 })),
  r('post', (c) => `/offers/mine/${c.offerId}/pause`, OWN), r('post', (c) => `/offers/mine/${c.offerId}/activate`, OWN),
  r('post', '/bookings', CUSTOMER, (c) => ({ spaceId: c.spaceId, date: '2030-01-05', start: '10:00', units: 1, payWith: 'wallet' })), r('post', '/bookings/quote', CUSTOMER, (c) => ({ spaceId: c.spaceId, date: '2030-01-05', start: '10:00', units: 1 })), r('get', '/bookings/mine', CUSTOMER),
  r('get', (c) => `/bookings/${c.bookingId}`, MINE), r('post', (c) => `/bookings/${c.bookingId}/pay`, MINE, () => ({ payWith: 'wallet' })),
  r('post', (c) => `/bookings/${c.bookingId}/cancel`, MINE, () => ({})),
  r('get', '/bookings/owner', OWNER), r('post', (c) => `/bookings/owner/${c.bookingId}/confirm`, OWN),
  r('post', (c) => `/bookings/owner/${c.bookingId}/reject`, OWN, () => ({ reason: 'دلیل' })),
  r('get', '/admin/bookings', ADMIN), r('post', (c) => `/admin/bookings/${c.bookingId}/cancel`, ADMIN, () => ({ reason: 'دلیل' })),
  r('post', '/coupons/check', [...CUSTOMER, 'admin'], (c) => ({ code: 'ABCD-EFGH', spaceId: c.spaceId, originalPrice: 1000 })),
  r('post', '/admin/coupons', ADMIN, () => ({})), r('post', '/admin/coupons/bulk', ADMIN, () => ({})), r('get', '/admin/coupons/generate-code', ADMIN),
  r('get', '/admin/coupons', ADMIN), r('get', (c) => `/admin/coupons/${c.couponId}`, ADMIN), r('get', (c) => `/admin/coupons/${c.couponId}/stats`, ADMIN),
  r('patch', (c) => `/admin/coupons/${c.couponId}`, ADMIN, () => ({})), r('post', (c) => `/admin/coupons/${c.couponId}/pause`, ADMIN),
  r('post', (c) => `/admin/coupons/${c.couponId}/activate`, ADMIN),
  r('get', '/earnings/mine', OWNER), r('get', '/admin/commission', ADMIN), r('patch', '/admin/commission', ADMIN, () => ({})),
  r('get', '/admin/commission/history', ADMIN), r('put', '/admin/commission/overrides/space/000000000000000000000001', ADMIN, () => ({ percent: 5 })),
  r('delete', '/admin/commission/overrides/space/000000000000000000000001', ADMIN), r('get', '/admin/earnings/overview', ADMIN),
  ...['financial', 'marketing'].flatMap((k) => [r('get', `/admin/analytics/${k}`, ADMIN), r('get', `/admin/analytics/${k}/export.xlsx`, ADMIN), r('get', `/admin/analytics/${k}/export.pdf`, ADMIN)]),
  r('get', '/admin/settings', ADMIN), r('patch', '/admin/settings', ADMIN, () => ({})), r('get', '/admin/audit-logs', ADMIN),
];

describe('permissions matrix: marketplace routes', () => {
  let t: TestApp;
  let tokens: Record<Who, string | undefined>;
  let student2: string;
  let ctx: Ctx;
  beforeAll(async () => {
    t = await createTestApp();
    await t.reset();
    const admin = (await adminLogin(t)).token;
    const manager = (await approvedUser(t, admin, '09121000001', clubManagerInput(t))).token;
    await makeClub(t, manager);
    const coach = (await approvedUser(t, admin, '09121000002', coachRegistration(t))).token;
    const u = await createUser(t, '09129990001');
    const student = (await login(t, '09129990001')).token;
    await createUser(t, '09129990002');
    student2 = (await login(t, '09129990002')).token;
    await t.app.get(WalletService).credit(u.id, 5_000_000, { kind: 'adjustment', description: 'x', idempotencyKey: 'perm:fund' });
    tokens = { anon: undefined, student, coach, manager, admin };
    const date = nextDate(0);
    const spaceId = await publishedSpace(t, manager, admin);
    const offer = await t.http().post('/api/v1/offers/mine').set(auth(manager)).send({ spaceId, date, start: '08:00', units: 1, discountPercent: 30, expiresAt: inHours(24) }).expect(201);
    const booking = await t.http().post('/api/v1/bookings').set(auth(student)).send({ spaceId, date, start: '10:00', units: 1, payWith: 'wallet' }).expect(201);
    const coupon = await t.http().post('/api/v1/admin/coupons').set(auth(admin)).send({ campaignName: 'تخفیف', code: 'PERM-10', discountType: 'percentage', discountValue: 10, startAt: inHours(-1), expiresAt: inHours(48), totalUsageLimit: 5 });
    ctx = { spaceId, offerId: offer.body.id, bookingId: booking.body.id, couponId: coupon.body.id ?? '000000000000000000000001' };
  });
  afterAll(async () => { await t.close(); });

  const call = (route: Route, who: Who, token = tokens[who]) => {
    const req = (t.http() as any)[route.m](`/api/v1${route.p(ctx)}`);
    if (token) req.set(auth(token));
    return route.m === 'get' || route.m === 'delete' ? req : req.send(route.body?.(ctx) ?? {});
  };
  const label = (route: Route, ...rest: unknown[]) => [route.m, route.p(ctx), ...rest];

  it('anonymous callers get 401 on every route', async () => {
    for (const route of ROUTES) expect(label(route, (await call(route, 'anon')).status)).toEqual(label(route, 401));
  });

  it('every signed-in role outside the allowed list gets 403', async () => {
    for (const route of ROUTES) {
      for (const who of ['student', 'coach', 'manager', 'admin'] as Who[]) {
        if (!route.allow.includes(who)) expect(label(route, who, (await call(route, who)).status)).toEqual(label(route, who, 403));
      }
    }
  });

  it('allowed roles never get 401/403/5xx on read routes', async () => {
    for (const route of ROUTES) {
      if (route.m !== 'get') continue;
      for (const who of route.allow === OWN ? ['manager' as Who] : route.allow === MINE ? ['student' as Who] : route.allow) expect(label(route, who, (await call(route, who)).status < 400)).toEqual(label(route, who, true));
    }
  });

  it('cross-owner access is 404 for owner routes', async () => {
    const cross: Route[] = [
      r('get', (c) => `/spaces/mine/${c.spaceId}`, []), r('patch', (c) => `/spaces/mine/${c.spaceId}`, [], () => ({ capacity: 3 })),
      r('post', (c) => `/spaces/mine/${c.spaceId}/active`, [], () => ({ active: false })),
      r('patch', (c) => `/offers/mine/${c.offerId}`, [], () => ({ discountPercent: 10 })),
      r('post', (c) => `/offers/mine/${c.offerId}/pause`, []), r('post', (c) => `/offers/mine/${c.offerId}/activate`, []),
      r('post', (c) => `/bookings/owner/${c.bookingId}/confirm`, []), r('post', (c) => `/bookings/owner/${c.bookingId}/reject`, [], () => ({ reason: 'دلیل' })),
    ];
    for (const route of cross) expect(label(route, (await call(route, 'coach')).status)).toEqual(label(route, 404));
    expect((await t.http().get('/api/v1/bookings/owner').set(auth(tokens.coach!)).expect(200)).body.items).toHaveLength(0);
  });

  it('cross-customer access is 404', async () => {
    const cross: Route[] = [
      r('get', (c) => `/bookings/${c.bookingId}`, []), r('post', (c) => `/bookings/${c.bookingId}/pay`, [], () => ({ payWith: 'wallet' })),
      r('post', (c) => `/bookings/${c.bookingId}/cancel`, [], () => ({})),
    ];
    for (const route of cross) expect(label(route, (await call(route, 'student', student2)).status)).toEqual(label(route, 404));
    expect((await t.http().get('/api/v1/bookings/mine').set(auth(student2)).expect(200)).body.items).toHaveLength(0);
  });

  it('public routes work anonymously', async () => {
    for (const p of ['/spaces', `/spaces/${ctx.spaceId}`, `/spaces/${ctx.spaceId}/availability`, `/spaces/${ctx.spaceId}/offers`, '/offers']) {
      await t.http().get(`/api/v1${p}`).expect(200);
    }
  });
});
