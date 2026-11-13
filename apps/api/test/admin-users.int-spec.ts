import { Global, Logger, Module, type INestApplication } from '@nestjs/common';
import { getConnectionToken } from '@nestjs/mongoose';
import { Test } from '@nestjs/testing';
import type Redis from 'ioredis';
import { Types, type Connection } from 'mongoose';
import request from 'supertest';
import { USER_NOTIFIER } from '../src/admin/admin-ports';
import { AdminModule } from '../src/admin/admin.module';
import { AdminUsersService } from '../src/admin/admin-users.service';
import { AuditModule } from '../src/audit/audit.module';
import { AuditService } from '../src/audit/audit.service';
import { AuthModule } from '../src/auth/auth.module';
import { StorageModule } from '../src/storage/storage.module';
import { PasswordService } from '../src/auth/password.service';
import { SessionStore } from '../src/auth/session.store';
import { TokenService } from '../src/auth/token.service';
import { ConfigModule, ENV } from '../src/config/config.module';
import { loadEnv, type Env } from '../src/config/env';
import { configureApp } from '../src/configure-app';
import { RedisModule } from '../src/redis/redis.module';
import { REDIS } from '../src/redis/redis.token';
import { ROLES, type AccountStatus, type Role } from '../src/users/account-status';
import { UsersService } from '../src/users/users.service';
import { loadTestEnv } from './helpers/env';
import { connectTestMongo, dropTestDb } from './helpers/mongo';
import { TEST_DBS, connectTestRedis, dropTestRedis, scanKeys, testRedisUrl } from './helpers/redis';

loadTestEnv();
process.env.REDIS_URL = testRedisUrl(TEST_DBS.adminUsers);

const PASSWORD = 'Correct-Pass-123';
const ALLOWED: Role[] = ['super_admin', 'users_admin'];
const END_USERS: Role[] = ['student', 'trainer', 'club_manager', 'organization', 'referee'];
const GHOST = 'aaaaaaaaaaaaaaaaaaaaaaaa';

function nid(n: number): string {
  const base = String(300000000 + n);
  let sum = 0;
  for (let i = 0; i < 9; i++) sum += Number(base[i]) * (10 - i);
  const r = sum % 11;
  return base + (r < 2 ? r : 11 - r);
}
const mobileOf = (n: number) => `0913${String(2000000 + n).padStart(7, '0')}`;

let seq = 0;
let ipSeq = 0;
const nextIp = () => `10.1.${(++ipSeq >> 8) & 255}.${ipSeq & 255}`;

interface Seeded { id: string; nationalId: string; mobile: string }

describe('Admin users API (real Mongo + Redis, full HTTP stack)', () => {
  let conn: Connection;
  let app: INestApplication;
  let users: UsersService;
  let sessions: SessionStore;
  let tokens: TokenService;
  let audit: AuditService;
  let adminRedis: Redis;
  let HASH: string;
  const notifications: { kind: string; id: string; reason?: string }[] = [];
  const logLines: string[] = [];
  const seededPii: string[] = [];
  const errorBodies: string[] = [];
  const env = (): Env => loadEnv(process.env);
  const server = () => app.getHttpServer();
  const col = (name: string) => conn.db!.collection(name);

  const P: Record<string, string> = {};
  const C: Record<string, string> = {};
  const S: Record<string, string> = {};

  async function mk(role: Role, status: AccountStatus = 'approved', extra: Partial<{ firstName: string; lastName: string; province: string; city: string; sport: string }> = {}): Promise<Seeded> {
    seq += 1;
    const u = await users.create({
      nationalId: nid(seq),
      mobile: mobileOf(seq),
      passwordHash: HASH,
      role,
      firstName: extra.firstName ?? 'Sara',
      lastName: extra.lastName ?? 'Karimi',
      provinceId: extra.province,
      cityId: extra.city,
      sportId: extra.sport,
      birthDate: new Date('1995-03-21T00:00:00.000Z'),
      gender: 'female',
    });
    if (status !== 'unverified') await col('users').updateOne({ _id: new Types.ObjectId(u.id) }, { $set: { status } });
    seededPii.push(nid(seq), mobileOf(seq));
    return { id: u.id, nationalId: nid(seq), mobile: mobileOf(seq) };
  }
  async function actor(role: Role, status: AccountStatus = 'approved') {
    const u = await mk(role, status);
    const { sid } = await sessions.create(u.id, { ua: 'jest', ip: '127.0.0.1' });
    return { ...u, sid, header: { Authorization: `Bearer ${tokens.signAccess({ id: u.id, role } as never, sid)}` } };
  }
  type Actor = Awaited<ReturnType<typeof actor>>;
  const search = (a: Actor, body: Record<string, unknown> = {}) => request(server()).post('/api/admin/users/search').set(a.header).send(body);
  const detail = (a: Actor, id: string) => request(server()).get(`/api/admin/users/${id}`).set(a.header);
  const setStatus = (a: Actor, id: string, body: Record<string, unknown>) => request(server()).post(`/api/admin/users/${id}/status`).set(a.header).send(body);
  const patch = (a: Actor, id: string, body: Record<string, unknown>) => request(server()).patch(`/api/admin/users/${id}`).set(a.header).send(body);
  const ids = (res: request.Response): string[] => (res.body.items as { id: string }[]).map((i) => i.id);
  const auditRows = (q: Record<string, unknown>) => audit.list(q, { page: 1, pageSize: 100 });
  const keep = (res: request.Response) => {
    if (res.status >= 400) errorBodies.push(JSON.stringify(res.body));
    return res;
  };

  let admin: Actor;
  let root: Actor;
  let u1: Seeded, u2: Seeded, u3: Seeded, u4: Seeded, u5: Seeded;

  beforeAll(async () => {
    adminRedis = await connectTestRedis(TEST_DBS.adminUsers);
    conn = await connectTestMongo('adminusers');
    HASH = await new PasswordService().hash(PASSWORD);
    for (const m of ['log', 'error', 'warn', 'debug', 'verbose', 'fatal'] as const) {
      jest.spyOn(Logger.prototype, m).mockImplementation((...a: unknown[]) => void logLines.push(a.map(String).join(' ')));
    }
    @Global()
    @Module({ providers: [{ provide: getConnectionToken(), useValue: conn }], exports: [getConnectionToken()] })
    class TestMongoModule {}
    const mod = await Test.createTestingModule({ imports: [ConfigModule, RedisModule, TestMongoModule, AuditModule, StorageModule, AuthModule, AdminModule] })
      .overrideProvider(ENV)
      .useValue(env())
      .overrideProvider(USER_NOTIFIER)
      .useValue({
        registrationApproved: async (id: string) => void notifications.push({ kind: 'approved', id }),
        registrationRejected: async (id: string, reason: string) => void notifications.push({ kind: 'rejected', id, reason }),
      })
      .compile();
    app = mod.createNestApplication({ logger: false });
    configureApp(app, env());
    await app.init();
    users = app.get(UsersService);
    sessions = app.get(SessionStore);
    tokens = app.get(TokenService);
    audit = app.get(AuditService);
    const redis = app.get<Redis>(REDIS);
    if (redis.status !== 'ready') await new Promise<void>((ok) => redis.once('ready', () => ok()));
    expect(redis.options.db).toBe(TEST_DBS.adminUsers);
    await conn.model('User').init();

    const ins = async (coll: string, docs: Record<string, unknown>[]) => (await col(coll).insertMany(docs)).insertedIds;
    const pIds = await ins('geo_provinces', [
      { code: 1, name: 'تهران', searchKey: 'تهران' },
      { code: 2, name: 'فارس', searchKey: 'فارس' },
    ]);
    P.tehran = String(pIds[0]); P.fars = String(pIds[1]);
    const cIds = await ins('geo_cities', [
      { provinceId: pIds[0], name: 'تهران', searchKey: 'تهران' },
      { provinceId: pIds[1], name: 'شیراز', searchKey: 'شیراز' },
      { provinceId: pIds[1], name: 'مرودشت', searchKey: 'مرودشت' },
    ]);
    C.tehran = String(cIds[0]); C.shiraz = String(cIds[1]); C.marvdasht = String(cIds[2]);
    const sIds = await ins('sports', [
      { name: 'کاراته', searchKey: 'کاراته', slug: 'karate', active: true, order: 0 },
      { name: 'تکواندو', searchKey: 'تکواندو', slug: 'taekwondo', active: true, order: 1 },
    ]);
    S.karate = String(sIds[0]); S.taekwondo = String(sIds[1]);

    admin = await actor('users_admin');
    root = await actor('super_admin');
    u1 = await mk('student', 'approved', { firstName: 'علي', lastName: 'كريمي', province: P.tehran, city: C.tehran, sport: S.karate });
    u2 = await mk('student', 'pending_review', { firstName: 'رضا', lastName: 'احمدی', province: P.tehran, city: C.tehran, sport: S.taekwondo });
    u3 = await mk('student', 'approved', { firstName: 'سارا', lastName: 'نیک‌پور', province: P.fars, city: C.shiraz, sport: S.karate });
    u4 = await mk('trainer', 'suspended', { firstName: 'مریم', lastName: 'حسینی', province: P.fars, city: C.marvdasht, sport: S.taekwondo });
    u5 = await mk('trainer', 'pending_review', { firstName: 'علی', lastName: 'رضایی', province: P.fars, city: C.shiraz, sport: S.karate });
  });

  // a fresh users_admin per test: the per-admin rate budgets must not couple tests together
  beforeEach(async () => {
    admin = await actor('users_admin');
  });

  afterAll(async () => {
    jest.restoreAllMocks();
    try {
      await app?.close();
    } finally {
      await dropTestRedis(adminRedis);
      await dropTestDb(conn);
    }
  });

  // ------------------------------------------------------------------ filters

  describe('filters', () => {
    it('no filters: end users only, newest first with a stable order, response shape', async () => {
      const res = await search(admin).expect(200);
      expect(Object.keys(res.body).sort()).toEqual(['items', 'page', 'pageSize', 'total']);
      expect(res.body).toMatchObject({ total: 5, page: 1, pageSize: 20 });
      expect(ids(res)).toEqual([u5.id, u4.id, u3.id, u2.id, u1.id]); // createdAt desc (ties by _id) - created in this order
      expect(Object.keys(res.body.items[0]).sort()).toEqual(
        ['city', 'createdAt', 'fullName', 'id', 'maskedNationalId', 'mobile', 'province', 'role', 'sport', 'status'],
      );
    });
    it('AND across filters', async () => {
      expect(ids(await search(admin, { provinceIds: [P.fars], sportIds: [S.karate], status: 'approved' }).expect(200))).toEqual([u3.id]);
      expect(ids(await search(admin, { role: 'trainer', status: 'suspended' }).expect(200))).toEqual([u4.id]);
      expect(ids(await search(admin, { provinceIds: [P.tehran], status: 'suspended' }).expect(200))).toEqual([]);
    });
    it('OR within an array filter', async () => {
      expect((await search(admin, { provinceIds: [P.tehran, P.fars] }).expect(200)).body.total).toBe(5);
      expect(ids(await search(admin, { provinceIds: [P.tehran, P.fars], sportIds: [S.karate] }).expect(200)).sort()).toEqual([u1.id, u3.id, u5.id].sort());
      expect(ids(await search(admin, { cityIds: [C.tehran, C.marvdasht] }).expect(200)).sort()).toEqual([u1.id, u2.id, u4.id].sort());
      expect(ids(await search(admin, { sportIds: [S.karate, S.taekwondo], cityIds: [C.shiraz] }).expect(200)).sort()).toEqual([u3.id, u5.id].sort());
    });
    it('empty arrays are no filter; unknown filter values/keys are 400', async () => {
      expect((await search(admin, { provinceIds: [], cityIds: [], sportIds: [] }).expect(200)).body.total).toBe(5);
      for (const bad of [{ role: 'wizard' }, { status: 'nope' }, { provinceIds: ['x'] }, { provinceIds: 'abc' }, { cityIds: [5] }, { evil: 1 }, { role: ['student'] }]) {
        const res = keep(await search(admin, bad));
        expect(res.status).toBe(400);
        expect(res.body.code).toBe('VALIDATION_FAILED');
      }
    });
    it('items carry names for province/city/sport and a masked national ID and mobile', async () => {
      const res = await search(admin, { cityIds: [C.marvdasht] }).expect(200);
      expect(res.body.items).toHaveLength(1);
      expect(res.body.items[0]).toMatchObject({
        id: u4.id, fullName: 'مریم حسینی', role: 'trainer', status: 'suspended', province: 'فارس', city: 'مرودشت', sport: 'تکواندو',
        maskedNationalId: `${u4.nationalId.slice(0, 3)}****${u4.nationalId.slice(7)}`,
        mobile: `${u4.mobile.slice(0, 4)}***${u4.mobile.slice(7)}`,
      });
    });
    it('masking: no list response ever contains a full national ID or full mobile', async () => {
      const body = JSON.stringify((await search(admin).expect(200)).body);
      for (const s of [u1, u2, u3, u4, u5]) {
        expect(body).not.toContain(s.nationalId);
        expect(body).not.toContain(s.mobile);
      }
    });
  });

  // ------------------------------------------------------------------ q

  describe('q search', () => {
    const q = async (text: string, extra: Record<string, unknown> = {}) => ids(await search(admin, { q: text, ...extra }).expect(200));
    it('name prefix, first+last or last+first, Persian/Arabic letter variants, spaces and ZWNJ ignored', async () => {
      expect(await q('علی')).toEqual([u5.id, u1.id]); // u1 stored with Arabic yeh, u5 with Persian
      expect(await q('علي')).toEqual([u5.id, u1.id]);
      expect(await q('كريمي')).toEqual([u1.id]); // last name, Arabic kaf/yeh
      expect(await q('کریمی علی')).toEqual([u1.id]); // last first
      expect(await q('علی کریمی')).toEqual([u1.id]);
      expect(await q('علیکریمی')).toEqual([u1.id]);
      expect(await q('نیک پور')).toEqual([u3.id]);
      expect(await q('نیکپور')).toEqual([u3.id]);
      expect(await q('نیک‌پور')).toEqual([u3.id]);
      expect(await q('  سارا  ')).toEqual([u3.id]);
    });
    it('combines with filters (AND)', async () => {
      expect(await q('علی', { provinceIds: [P.fars] })).toEqual([u5.id]);
      expect(await q('علی', { status: 'suspended' })).toEqual([]);
    });
    it('mobile prefix (Latin and Persian digits, with or without the leading 0); national ID prefix', async () => {
      expect(await q(u3.mobile)).toEqual([u3.id]);
      expect(await q(u3.mobile.slice(0, 9))).toContain(u3.id);
      expect(await q(u3.mobile.slice(1))).toEqual([u3.id]);
      expect(await q(u3.mobile.replace(/\d/g, (d) => String.fromCharCode(0x06f0 + Number(d))))).toEqual([u3.id]);
      expect(await q(u2.nationalId)).toEqual([u2.id]);
      expect(await q(u2.nationalId.slice(0, 9))).toEqual([u2.id]);
      expect(await q(`${u2.nationalId.slice(0, 5)} ${u2.nationalId.slice(5, 9)}`)).toEqual([u2.id]);
    });
    it('digits match prefixes only, never the middle of a mobile or national ID', async () => {
      expect(await q(u3.mobile.slice(3, 9))).toEqual([]);
      expect(await q(u3.nationalId.slice(2, 8))).toEqual([]);
    });
    it('regex metacharacters are literals (no injection, no error)', async () => {
      for (const evil of ['.*', '^^', '$$', '(((', '[a-', '\\\\', 'ا|ب', '(?:x)+', '.{0,}', '\\d+', '0.*', '09.*']) {
        const res = await search(admin, { q: evil });
        expect(res.status).toBe(200);
        expect(res.body.total).toBe(0);
      }
    });
    it('too short, too long and non-string q are 400 and never echoed', async () => {
      for (const bad of ['ع', '1', '۰', '‌‌', 'x'.repeat(51), u1.nationalId.repeat(6), 12345, { $ne: '' }]) {
        const res = keep(await search(admin, { q: bad }));
        expect(res.status).toBe(400);
        expect(res.body.code).toBe('VALIDATION_FAILED');
        expect(JSON.stringify(res.body)).not.toContain(u1.nationalId);
      }
      expect((await search(admin, { q: '' }).expect(200)).body.total).toBe(5); // blank q = no q
      expect((await search(admin, { q: 'ab' }).expect(200)).body.total).toBe(0); // exactly 2 is allowed
    });
    it('uses indexes: no collection scan for name, mobile or national-ID queries', async () => {
      const users = col('users');
      const plans = [
        { searchName: { $regex: '^علی' } },
        { mobile: { $regex: '^0913' } },
        { nationalId: { $regex: '^3000' } },
      ];
      for (const f of plans) {
        const ex = JSON.stringify(await users.find({ role: { $in: END_USERS }, ...f }).explain('queryPlanner'));
        expect(ex).toContain('IXSCAN');
      }
    });
  });

  // ------------------------------------------------------------------ staff visibility

  describe('staff accounts', () => {
    let fin: Seeded;
    beforeAll(async () => {
      fin = await mk('finance_admin', 'approved', { firstName: 'مالی', lastName: 'مدیر' });
    });
    it('are not in the default listing for anyone', async () => {
      expect(ids(await search(root).expect(200))).not.toContain(fin.id);
      expect(ids(await search(admin).expect(200))).not.toContain(fin.id);
    });
    it('super_admin lists them only with an explicit role filter', async () => {
      const res = await search(root, { role: 'finance_admin' }).expect(200);
      expect(ids(res)).toEqual([fin.id]);
      expect(res.body.items[0]).toMatchObject({ province: '', city: '', sport: '' });
      expect(ids(await search(root, { role: 'super_admin' }).expect(200))).toContain(root.id);
    });
    it('users_admin never sees staff, even with the role filter or a matching q', async () => {
      for (const role of ['finance_admin', 'super_admin', 'users_admin']) {
        const res = await search(admin, { role }).expect(200);
        expect(res.body).toMatchObject({ items: [], total: 0 });
      }
      expect(ids(await search(admin, { q: 'مالی' }).expect(200))).toEqual([]);
    });
    it('detail of a staff account: 404 for users_admin, allowed for super_admin', async () => {
      expect(keep(await detail(admin, fin.id)).status).toBe(404);
      const res = await detail(root, fin.id).expect(200);
      expect(res.body).toMatchObject({ id: fin.id, role: 'finance_admin', province: null });
    });
    it('users_admin cannot change status or profile of staff (403); super_admin can', async () => {
      for (const target of [fin.id, root.id]) {
        const s = keep(await setStatus(admin, target, { to: 'suspended', reason: 'تست' }));
        expect(s.status).toBe(403);
        expect(s.body.code).toBe('FORBIDDEN_POLICY');
        expect(keep(await patch(admin, target, { firstName: 'هکر' })).status).toBe(403);
      }
      await setStatus(root, fin.id, { to: 'suspended', reason: 'تعلیق آزمایشی' }).expect(200);
      expect((await patch(root, fin.id, { firstName: 'مالیه' })).status).toBe(200);
    });
    it('self actions: nobody changes their own status (409), but the check precedes everything else', async () => {
      for (const a of [root, admin]) {
        const res = keep(await setStatus(a, a.id, { to: 'suspended', reason: 'خودم' }));
        expect(res.status).toBe(409);
        expect(res.body.code).toBe('SELF_ACTION_FORBIDDEN');
        expect(await sessions.isActive(a.sid)).toBe(true);
      }
    });
  });

  // ------------------------------------------------------------------ detail

  describe('detail', () => {
    it('returns the full record to users_admin and super_admin and writes user.view_full with meta {userId} only', async () => {
      const t = await mk('trainer', 'approved', { firstName: 'نگار', lastName: 'صادقی', province: P.fars, city: C.shiraz, sport: S.karate });
      await col('trainer_profiles').insertOne({ userId: t.id, level: 'A', yearsOfExperience: 7, clubName: 'ققنوس', createdAt: new Date(), updatedAt: new Date() });
      for (const [a, ip] of [[admin, '10.9.9.1'], [root, '10.9.9.2']] as const) {
        const res = await detail(a, t.id).set('x-forwarded-for', ip).expect(200);
        expect(res.body).toMatchObject({
          id: t.id, role: 'trainer', status: 'approved', firstName: 'نگار', lastName: 'صادقی', nationalId: t.nationalId, mobile: t.mobile,
          birthDate: '1995-03-21', gender: 'female',
          province: { id: P.fars, name: 'فارس' }, city: { id: C.shiraz, name: 'شیراز' }, sport: { id: S.karate, name: 'کاراته' },
          profile: { level: 'A', yearsOfExperience: 7, clubName: 'ققنوس' }, documents: [], statusHistory: [],
        });
        expect(typeof res.body.createdAt).toBe('string');
        expect(Object.keys(res.body)).not.toContain('passwordHash');
        expect(JSON.stringify(res.body)).not.toMatch(/passwordHash|searchName|argon2/);
        const rows = (await auditRows({ action: 'user.view_full', targetId: t.id })).filter((r) => r.actorId === a.id);
        expect(rows).toHaveLength(1);
        expect(rows[0]).toMatchObject({ actorRole: a === admin ? 'users_admin' : 'super_admin', targetType: 'user', targetId: t.id, meta: { userId: t.id } });
        expect(Object.keys(rows[0].meta as object)).toEqual(['userId']);
      }
    });
    it('a role outside FULL_PII_ROLES (reachable only below the guard) gets masked values', async () => {
      const svc = app.get(AdminUsersService);
      const res = await svc.detail({ id: root.id, role: 'support' }, u1.id);
      expect(res.nationalId).toBe(`${u1.nationalId.slice(0, 3)}****${u1.nationalId.slice(7)}`);
      expect(res.mobile).toBe(`${u1.mobile.slice(0, 4)}***${u1.mobile.slice(7)}`);
      const full = await svc.detail({ id: root.id, role: 'super_admin' }, u1.id);
      expect(full.nationalId).toBe(u1.nationalId);
    });
    it('invalid / unknown ids are 404 USER_NOT_FOUND', async () => {
      for (const id of ['not-an-id', '123', GHOST, '%00', 'z'.repeat(24)]) {
        const res = keep(await detail(admin, id));
        expect(res.status).toBe(404);
        expect(res.body.code).toBe('USER_NOT_FOUND');
      }
    });
  });

  // ------------------------------------------------------------------ status

  describe('status', () => {
    it('approve from pending_review needs no reason, clears statusReason, notifies, audits {from,to}', async () => {
      const t = await mk('student', 'pending_review');
      notifications.length = 0;
      const res = await setStatus(admin, t.id, { to: 'approved' }).expect(200);
      expect(res.body).toMatchObject({ id: t.id, status: 'approved' });
      expect(res.body.statusReason).toBeUndefined();
      expect(res.body.statusHistory[0]).toMatchObject({ from: 'pending_review', to: 'approved', actorName: 'Sara Karimi' });
      expect(notifications).toEqual([{ kind: 'approved', id: t.id }]);
      const rows = (await auditRows({ action: 'user.status_change', targetId: t.id }));
      expect(rows).toHaveLength(1);
      expect(rows[0]).toMatchObject({ actorId: admin.id, meta: { from: 'pending_review', to: 'approved' } });
      expect(Object.keys(rows[0].meta as object).sort()).toEqual(['from', 'to']);
    });
    it('reject needs a reason (400 when missing/blank/over 500), only from pending_review; the reason is stored, not audited', async () => {
      const t = await mk('student', 'pending_review');
      for (const reason of [undefined, '', '   ', 'x'.repeat(501)]) {
        const res = keep(await setStatus(admin, t.id, { to: 'rejected', ...(reason === undefined ? {} : { reason }) }));
        expect(res.status).toBe(400);
        expect(res.body.details.fields).toEqual(['reason']);
      }
      expect((await detail(admin, t.id)).body.status).toBe('pending_review');
      notifications.length = 0;
      const reason = 'تصویر کارت ملی ناخوانا است';
      const res = await setStatus(admin, t.id, { to: 'rejected', reason: `  ${reason}  ` }).expect(200);
      expect(res.body).toMatchObject({ status: 'rejected', statusReason: reason });
      expect(res.body.statusHistory[0]).toMatchObject({ from: 'pending_review', to: 'rejected', reason });
      expect(notifications).toEqual([{ kind: 'rejected', id: t.id, reason }]);
      const row = (await auditRows({ action: 'user.status_change', targetId: t.id }))[0];
      expect(row.meta).toEqual({ from: 'pending_review', to: 'rejected' });
      expect(JSON.stringify(row)).not.toContain('ناخوانا');
      expect(logLines.join('\n')).not.toContain('ناخوانا');
      // 500 exactly is fine on another account
      const t2 = await mk('student', 'pending_review');
      await setStatus(admin, t2.id, { to: 'rejected', reason: 'ر'.repeat(500) }).expect(200);
    });
    it('illegal transitions are 409 INVALID_STATUS_TRANSITION with a Persian message', async () => {
      const cases: [AccountStatus, Record<string, unknown>][] = [
        ['approved', { to: 'rejected', reason: 'دلیل' }],
        ['rejected', { to: 'approved' }],
        ['unverified', { to: 'approved' }],
        ['unverified', { to: 'suspended', reason: 'دلیل' }],
        ['approved', { to: 'approved' }],
        ['suspended', { to: 'rejected', reason: 'دلیل' }],
        ['blocked', { to: 'suspended', reason: 'دلیل' }],
      ];
      for (const [from, body] of cases) {
        const t = await mk('student', from);
        const res = keep(await setStatus(admin, t.id, body));
        expect(res.status).toBe(409);
        expect(res.body.code).toBe('INVALID_STATUS_TRANSITION');
        expect(res.body.message).toMatch(/[؀-ۿ]/);
        expect((await detail(admin, t.id)).body.status).toBe(from);
      }
    });
    it('only approved|rejected|suspended|blocked are valid targets (pending_review/unverified/garbage are 400)', async () => {
      const t = await mk('student', 'rejected');
      for (const to of ['pending_review', 'unverified', 'wizard', '', 5, null]) {
        const res = keep(await setStatus(admin, t.id, { to, reason: 'دلیل' }));
        expect(res.status).toBe(400);
      }
    });
    it('suspend, reactivate, block and unblock (reason required for suspend, block and unblock)', async () => {
      const t = await mk('student', 'approved');
      expect(keep(await setStatus(admin, t.id, { to: 'suspended' })).status).toBe(400);
      let res = await setStatus(admin, t.id, { to: 'suspended', reason: 'شکایت' }).expect(200);
      expect(res.body).toMatchObject({ status: 'suspended', statusReason: 'شکایت' });
      res = await setStatus(admin, t.id, { to: 'approved' }).expect(200); // reactivate
      expect(res.body.status).toBe('approved');
      expect(res.body.statusReason).toBeUndefined();
      expect(keep(await setStatus(admin, t.id, { to: 'blocked' })).status).toBe(400);
      await setStatus(admin, t.id, { to: 'blocked', reason: 'تقلب' }).expect(200);
      expect(keep(await setStatus(admin, t.id, { to: 'approved' })).body.details.fields).toEqual(['reason']); // unblock needs a reason
      res = await setStatus(admin, t.id, { to: 'approved', reason: 'بررسی مجدد' }).expect(200);
      expect(res.body.status).toBe('approved');
      expect(res.body.statusHistory.map((h: { to: string }) => h.to)).toEqual(['approved', 'blocked', 'approved', 'suspended']);
    });
    it('unknown or malformed ids are 404', async () => {
      for (const id of [GHOST, 'bogus']) expect(keep(await setStatus(admin, id, { to: 'approved' })).status).toBe(404);
    });

    it('suspend revokes ALL sessions of that user: a token obtained by a real login stops working and stays dead after reactivation', async () => {
      const t = await mk('student', 'approved');
      const login = () => request(server()).post('/api/auth/login').set('x-forwarded-for', nextIp()).send({ nationalId: t.nationalId, password: PASSWORD });
      const l1 = await login().expect(200);
      const l2 = await login().expect(200);
      const me = (token: string) => request(server()).get('/api/auth/me').set({ Authorization: `Bearer ${token}` });
      await me(l1.body.accessToken).expect(200);
      expect(await scanKeys(adminRedis, `user_sessions:${t.id}*`)).not.toHaveLength(0);

      await setStatus(admin, t.id, { to: 'suspended', reason: 'تعلیق' }).expect(200);
      expect((await me(l1.body.accessToken)).status).toBe(401);
      expect((await me(l2.body.accessToken)).status).toBe(401);

      await setStatus(admin, t.id, { to: 'approved' }).expect(200);
      // status is fine again, so only the REVOCATION can keep the old tokens dead
      expect((await me(l1.body.accessToken)).status).toBe(401);
      expect((await me(l2.body.accessToken)).status).toBe(401);
      const fresh = await login().expect(200);
      await me(fresh.body.accessToken).expect(200);
    });
    it('block revokes all sessions too; reject and approve do not touch sessions', async () => {
      const t = await actor('student');
      await setStatus(admin, t.id, { to: 'blocked', reason: 'سوءاستفاده' }).expect(200);
      expect(await sessions.isActive(t.sid)).toBe(false);
      await setStatus(admin, t.id, { to: 'approved', reason: 'رفع انسداد' }).expect(200);
      expect((await request(server()).get('/api/auth/me').set(t.header)).status).toBe(401);

      const p = await mk('student', 'pending_review');
      const { sid } = await sessions.create(p.id, { ua: 'jest', ip: '127.0.0.1' });
      await setStatus(admin, p.id, { to: 'rejected', reason: 'مدارک ناقص' }).expect(200);
      expect(await sessions.isActive(sid)).toBe(true);
    });
  });

  // ------------------------------------------------------------------ patch

  describe('PATCH', () => {
    it('updates only allowed profile fields, refreshes the search keys, audits field NAMES only', async () => {
      const t = await mk('student', 'approved', { firstName: 'Ali', lastName: 'Old', province: P.tehran, city: C.tehran, sport: S.karate });
      const res = await patch(admin, t.id, {
        lastName: '  نوروزی ', firstName: 'پگاه', birthDate: '1999-12-30', gender: 'male', provinceId: P.fars, cityId: C.shiraz, sportId: S.taekwondo,
      }).expect(200);
      expect(res.body).toMatchObject({
        firstName: 'پگاه', lastName: 'نوروزی', birthDate: '1999-12-30', gender: 'male',
        province: { id: P.fars }, city: { id: C.shiraz }, sport: { id: S.taekwondo }, nationalId: t.nationalId, mobile: t.mobile,
      });
      expect(ids(await search(admin, { q: 'نوروزی پگاه' }))).toEqual([t.id]);
      expect(ids(await search(admin, { q: 'Old' }))).toEqual([]);
      const rows = await auditRows({ action: 'user.update', targetId: t.id });
      expect(rows).toHaveLength(1);
      expect(rows[0].meta).toEqual({ fields: ['firstName', 'lastName', 'birthDate', 'gender', 'provinceId', 'cityId', 'sportId'] });
      const json = JSON.stringify(rows[0]);
      for (const v of ['پگاه', 'نوروزی', '1999', P.fars, t.nationalId]) expect(json).not.toContain(v);
    });
    it('a partial patch changes exactly what was sent', async () => {
      const t = await mk('student', 'approved', { firstName: 'Reza', lastName: 'Same', province: P.fars, city: C.shiraz, sport: S.karate });
      await patch(admin, t.id, { gender: 'male' }).expect(200);
      const d = (await detail(admin, t.id)).body;
      expect(d).toMatchObject({ firstName: 'Reza', lastName: 'Same', gender: 'male', birthDate: '1995-03-21', city: { id: C.shiraz } });
      expect((await auditRows({ action: 'user.update', targetId: t.id }))[0].meta).toEqual({ fields: ['gender'] });
    });
    it('mobile, nationalId, role, status and unknown keys are rejected (400) and nothing changes', async () => {
      const t = await mk('student', 'approved');
      for (const body of [
        { mobile: '09120000000' }, { nationalId: nid(999) }, { role: 'super_admin' }, { status: 'approved' }, { passwordHash: 'x' }, { searchName: 'x' },
        { firstName: 'Ok', role: 'super_admin' },
      ]) {
        const res = keep(await patch(admin, t.id, body));
        expect(res.status).toBe(400);
        expect(res.body.code).toBe('VALIDATION_FAILED');
      }
      expect(await auditRows({ action: 'user.update', targetId: t.id })).toHaveLength(0);
      expect((await detail(admin, t.id)).body).toMatchObject({ role: 'student', mobile: t.mobile, nationalId: t.nationalId });
    });
    it('validation: empty body, names, dates, gender, ids, geo consistency (400 with field names)', async () => {
      const t = await mk('student', 'approved', { province: P.fars, city: C.shiraz, sport: S.karate });
      const bad: [Record<string, unknown>, string[]][] = [
        [{}, ['body']],
        [{ firstName: 'A' }, ['firstName']],
        [{ firstName: 'Ali9' }, ['firstName']],
        [{ lastName: 'x'.repeat(61) }, ['lastName']],
        [{ firstName: '<b>x</b>' }, ['firstName']],
        [{ birthDate: '2999-01-01' }, ['birthDate']],
        [{ birthDate: '1899-12-31' }, ['birthDate']],
        [{ birthDate: '1995-02-30' }, ['birthDate']],
        [{ birthDate: '۱۳۷۴/۰۱/۰۱' }, ['birthDate']],
        [{ gender: 'other' }, ['gender']],
        [{ provinceId: 'xyz' }, ['provinceId']],
        [{ provinceId: GHOST }, ['provinceId']],
        [{ sportId: GHOST }, ['sportId']],
        [{ cityId: GHOST }, ['cityId']],
        [{ cityId: C.tehran }, ['cityId']], // city of another province than the user's
        [{ provinceId: P.tehran, cityId: C.shiraz }, ['provinceId']],
        [{ provinceId: P.tehran }, ['cityId']], // stored city would no longer belong to the province
        [{ firstName: null }, ['body']],
      ];
      for (const [body, fields] of bad) {
        const res = keep(await patch(admin, t.id, body));
        expect([body, res.status]).toEqual([body, 400]);
        expect([body, res.body.details.fields]).toEqual([body, fields]);
      }
      await patch(admin, t.id, { provinceId: P.tehran, cityId: C.tehran }).expect(200);
      expect(keep(await patch(admin, GHOST, { firstName: 'Ali' })).status).toBe(404);
      expect(keep(await patch(admin, 'zzz', { firstName: 'Ali' })).status).toBe(404);
    });
  });

  // ------------------------------------------------------------------ pii hygiene (runs late: reads everything written so far)

  describe('PII hygiene', () => {
    it('no audit row, error response or log line contains any seeded national ID or mobile', async () => {
      const rows = await col('audit_logs').find({}).toArray();
      expect(rows.length).toBeGreaterThan(5);
      const blob = JSON.stringify(rows) + errorBodies.join('\n') + logLines.join('\n');
      expect(errorBodies.length).toBeGreaterThan(20);
      for (const v of new Set(seededPii)) expect(blob).not.toContain(v);
      // the audit meta of every action of this task is made of ids, statuses and field names only
      for (const r of rows.filter((x) => String(x.action).startsWith('user.'))) {
        expect(JSON.stringify(r.meta)).not.toMatch(/\d{10}/);
      }
    });
  });

  // ------------------------------------------------------------------ pagination (creates many users: keep last)

  describe('pagination', () => {
    const made: string[] = [];
    beforeAll(async () => {
      for (let i = 0; i < 23; i += 1) made.push((await mk('referee', 'approved', { firstName: `Page${i}`, lastName: 'Bulk' })).id);
    });
    it('defaults page=1 pageSize=20; pages are disjoint, complete and ordered; total counts the filter', async () => {
      const p1 = await search(admin, { role: 'referee' }).expect(200);
      expect(p1.body).toMatchObject({ total: 23, page: 1, pageSize: 20 });
      expect(p1.body.items).toHaveLength(20);
      const p2 = await search(admin, { role: 'referee', page: 2 }).expect(200);
      expect(p2.body.items).toHaveLength(3);
      expect([...ids(p1), ...ids(p2)]).toEqual([...made].reverse());
      const small = [] as string[];
      for (let page = 1; page <= 5; page += 1) small.push(...ids(await search(admin, { role: 'referee', page, pageSize: 5 }).expect(200)));
      expect(small).toEqual([...made].reverse());
    });
    it('page past the end is an empty page with the true total; bounds are enforced', async () => {
      const far = await search(admin, { role: 'referee', page: 99 }).expect(200);
      expect(far.body).toMatchObject({ items: [], total: 23, page: 99 });
      expect((await search(admin, { role: 'referee', pageSize: 100 }).expect(200)).body.pageSize).toBe(100);
      expect((await search(admin, { role: 'referee', pageSize: 1 }).expect(200)).body.items).toHaveLength(1);
      for (const bad of [{ pageSize: 101 }, { pageSize: 0 }, { pageSize: -1 }, { page: 0 }, { page: -3 }, { page: 1.5 }, { pageSize: '20' }, { page: 10001 }, { pageSize: 1e9 }]) {
        const res = keep(await search(admin, bad));
        expect([bad, res.status]).toEqual([bad, 400]);
      }
    });
    it('total uses the same filter as the items (with q and status)', async () => {
      const res = await search(admin, { role: 'referee', q: 'Page1', status: 'approved' }).expect(200);
      expect(res.body.total).toBe(11); // Page1, Page10..Page19
      expect(res.body.items).toHaveLength(11);
    });
  });

  // ------------------------------------------------------------------ rate limit (last: burns the budget of one admin)

  describe('rate limiting', () => {
    it('searches are limited per admin (429 + RATE_LIMITED), other admins are unaffected', async () => {
      const a = await actor('users_admin');
      for (let i = 0; i < 60; i += 1) await search(a, { role: 'student', pageSize: 1 }).expect(200);
      const res = keep(await search(a));
      expect(res.status).toBe(429);
      expect(res.body.code).toBe('RATE_LIMITED');
      await search(root).expect(200);
    });
  });

  // ------------------------------------------------------------------ authz (last: the end-user actors it creates would change the listing totals)

  describe('role matrix over all 13 roles', () => {
    it.each(ROLES.filter((r) => !ALLOWED.includes(r)))('%s is refused on every route with 403 FORBIDDEN_POLICY', async (role) => {
      const a = await actor(role);
      for (const res of [
        await search(a),
        await detail(a, GHOST),
        await setStatus(a, GHOST, { to: 'approved' }),
        await patch(a, GHOST, { firstName: 'Ali' }),
      ]) {
        expect(res.status).toBe(403);
        expect(res.body.code).toBe('FORBIDDEN_POLICY');
      }
    });
    it.each(ALLOWED)('%s is allowed', async (role) => {
      const a = role === 'users_admin' ? admin : root;
      expect((await search(a)).status).toBe(200);
      expect((await detail(a, GHOST)).status).toBe(404);
    });
    it('anonymous -> 401 and responses are never cacheable', async () => {
      await request(server()).post('/api/admin/users/search').send({}).expect(401);
      await request(server()).get(`/api/admin/users/${GHOST}`).expect(401);
      expect((await search(admin)).headers['cache-control']).toBe('no-store');
      expect((await detail(admin, u1.id)).headers['cache-control']).toBe('no-store');
    });
    it('there is no GET list route (nothing PII-ish can reach a query string)', async () => {
      const res = await request(server()).get('/api/admin/users?q=0913').set(admin.header);
      expect(res.status).toBe(404);
    });
  });
});
