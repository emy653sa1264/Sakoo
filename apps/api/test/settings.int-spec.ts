import { Global, Module, type INestApplication } from '@nestjs/common';
import { getConnectionToken, getModelToken } from '@nestjs/mongoose';
import { Test } from '@nestjs/testing';
import type Redis from 'ioredis';
import type { Connection, Model } from 'mongoose';
import request from 'supertest';
import { AuditModule } from '../src/audit/audit.module';
import { AuditService } from '../src/audit/audit.service';
import { AuthModule } from '../src/auth/auth.module';
import { SessionStore } from '../src/auth/session.store';
import { TokenService } from '../src/auth/token.service';
import { ConfigModule, ENV } from '../src/config/config.module';
import { loadEnv, type Env } from '../src/config/env';
import { configureApp } from '../src/configure-app';
import { RedisModule } from '../src/redis/redis.module';
import { REDIS } from '../src/redis/redis.token';
import { DEFAULTS, DEFAULT_SMS_TEMPLATES } from '../src/settings/defaults';
import { Setting } from '../src/settings/setting.schema';
import { PUBLIC_KEYS, SETTING_KEYS } from '../src/settings/setting-schemas';
import { SettingsModule } from '../src/settings/settings.module';
import { SettingsService } from '../src/settings/settings.service';
import { ROLES, type AccountStatus, type Role } from '../src/users/account-status';
import { UsersService } from '../src/users/users.service';
import { loadTestEnv } from './helpers/env';
import { connectTestMongo, dropTestDb } from './helpers/mongo';
import { TEST_DBS, connectTestRedis, dropTestRedis, testRedisUrl } from './helpers/redis';

loadTestEnv();
process.env.REDIS_URL = testRedisUrl(TEST_DBS.settings);

const sys = { id: null, role: null };
const root = { id: 'root1', role: 'super_admin' as const };
const ALLOWED: Role[] = ['super_admin', 'users_admin'];
let seq = 0;

describe('Settings (real Mongo + Redis, full HTTP stack)', () => {
  let conn: Connection;
  let app: INestApplication;
  let users: UsersService;
  let sessions: SessionStore;
  let tokens: TokenService;
  let audit: AuditService;
  let svc: SettingsService;
  let model: Model<Setting>;
  let adminRedis: Redis;
  const env = (): Env => loadEnv(process.env);
  const server = () => app.getHttpServer();
  const clearCache = () => (svc as unknown as { cache: Map<string, unknown> }).cache.clear();

  async function mk(role: Role, status: AccountStatus = 'approved') {
    seq += 1;
    const u = await users.create({
      nationalId: String(2300000000 + seq),
      mobile: `0915${String(2000000 + seq).padStart(7, '0')}`,
      passwordHash: 'hash-dummy-never-shown',
      role,
      firstName: 'Sara',
      lastName: 'Karimi',
    });
    if (status !== 'unverified') {
      await users.setStatus(u.id, 'pending_review', sys);
      if (status === 'approved') await users.setStatus(u.id, 'approved', root);
      if (status === 'rejected') await users.setStatus(u.id, 'rejected', root);
    }
    return u;
  }
  async function bearer(role: Role, status: AccountStatus = 'approved') {
    const u = await mk(role, status);
    const { sid } = await sessions.create(u.id, { ua: 'jest', ip: '127.0.0.1' });
    return { id: u.id, header: { Authorization: `Bearer ${tokens.signAccess(u, sid)}` } };
  }
  const adminGet = (h: Record<string, string>) => request(server()).get('/api/admin/settings').set(h);
  const adminPut = (key: string, value: unknown, h: Record<string, string>) => request(server()).put(`/api/admin/settings/${key}`).set(h).send({ value });

  beforeAll(async () => {
    adminRedis = await connectTestRedis(TEST_DBS.settings);
    conn = await connectTestMongo('settings');
    @Global()
    @Module({ providers: [{ provide: getConnectionToken(), useValue: conn }], exports: [getConnectionToken()] })
    class TestMongoModule {}
    const mod = await Test.createTestingModule({ imports: [ConfigModule, RedisModule, TestMongoModule, AuditModule, AuthModule, SettingsModule] })
      .overrideProvider(ENV)
      .useValue(env())
      .compile();
    app = mod.createNestApplication({ logger: false });
    configureApp(app, env());
    await app.init();
    users = app.get(UsersService);
    sessions = app.get(SessionStore);
    tokens = app.get(TokenService);
    audit = app.get(AuditService);
    svc = app.get(SettingsService);
    model = app.get(getModelToken(Setting.name));
    await model.init(); // unique index in place before the concurrency test
    const redis = app.get<Redis>(REDIS);
    if (redis.status !== 'ready') await new Promise<void>((ok) => redis.once('ready', () => ok()));
    expect(redis.options.db).toBe(TEST_DBS.settings);
  });
  afterAll(async () => {
    try {
      await app?.close();
    } finally {
      await dropTestRedis(adminRedis);
      await dropTestDb(conn);
    }
  });

  it('empty DB: GET /admin/settings returns every default, exact key set, no-store', async () => {
    const a = await bearer('super_admin');
    const res = await adminGet(a.header).expect(200);
    expect(Object.keys(res.body).sort()).toEqual([...SETTING_KEYS].sort());
    expect(res.body).toEqual(DEFAULTS);
    expect(Object.values(res.body['contact.info']).every((v) => v === '')).toBe(true);
    expect(res.headers['cache-control']).toBe('no-store');
  });

  it('set/get round trip with normalisation, echo {key,value}, audit row with meta exactly {key}', async () => {
    const a = await bearer('users_admin');
    const value = { ...DEFAULTS['contact.info'], address: '  شیراز، صدرا  ', phone: '۰۷۱-۳۲۳۴', email: 'info@sakuu.ir' };
    const res = await adminPut('contact.info', value, a.header).expect(200);
    expect(Object.keys(res.body).sort()).toEqual(['key', 'value']);
    expect(res.body.key).toBe('contact.info');
    expect(res.body.value.address).toBe('شیراز، صدرا');
    expect(res.body.value.phone).toBe('071-3234');
    expect(res.headers['cache-control']).toBe('no-store');
    const got = await adminGet(a.header).expect(200);
    expect(got.body['contact.info']).toEqual(res.body.value); // same process: cache was invalidated on set
    const rows = await audit.list({ action: 'settings.update', targetId: 'contact.info' }, { page: 1, pageSize: 10 });
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ actorId: a.id, actorRole: 'users_admin', targetType: 'setting', targetId: 'contact.info', meta: { key: 'contact.info' } });
    expect(Object.keys(rows[0].meta as object)).toEqual(['key']);
    expect(JSON.stringify(rows[0])).not.toContain('sakuu.ir');
    const stored = await model.findOne({ key: 'contact.info' }).lean();
    expect(stored).toMatchObject({ updatedBy: a.id });
  });

  it('every key accepts its own default value via PUT (except read-only otp.limits)', async () => {
    const a = await bearer('super_admin');
    for (const k of SETTING_KEYS.filter((x) => x !== 'otp.limits')) {
      const res = await adminPut(k, DEFAULTS[k], a.header).expect(200);
      expect(res.body.value).toEqual(DEFAULTS[k]);
    }
  });

  it('validation: 400 VALIDATION_FAILED with field paths and no echoed values', async () => {
    const a = await bearer('super_admin');
    const docs = structuredClone(DEFAULTS['documents.limits']) as Record<string, any>;
    docs.other.maxBytes = 52_428_801;
    docs.club_stamp.mime = ['image/gif'];
    const res = await adminPut('documents.limits', docs, a.header).expect(400);
    expect(res.body.code).toBe('VALIDATION_FAILED');
    expect(res.body.details.fields.sort()).toEqual(['value.club_stamp.mime.0', 'value.other.maxBytes']);
    expect(JSON.stringify(res.body)).not.toContain('52428801');
    expect(JSON.stringify(res.body)).not.toContain('gif');

    const sms = structuredClone(DEFAULT_SMS_TEMPLATES) as Record<string, string>;
    sms['SMS-02'] = 'کد ورود شما';
    sms['SMS-03'] = 'سلام 😀';
    expect((await adminPut('sms.templates', sms, a.header).expect(400)).body.details.fields.sort()).toEqual(['value.SMS-02', 'value.SMS-03']);
    expect((await adminPut('app.versionPolicy', { minSupportedBuild: -1 }, a.header).expect(400)).body.details.fields).toEqual(['value.minSupportedBuild']);
    await request(server()).put('/api/admin/settings/app.versionPolicy').set(a.header).send({}).expect(400);
    await request(server()).put('/api/admin/settings/app.versionPolicy').set(a.header).send({ value: null }).expect(400);
    // a rejected PUT leaves the stored value untouched
    expect((await adminGet(a.header)).body['sms.templates']).toEqual(DEFAULT_SMS_TEMPLATES);
  });

  it('unknown key 404 SETTING_NOT_FOUND; otp.limits refused with SETTING_READ_ONLY', async () => {
    const a = await bearer('super_admin');
    const nf = await adminPut('no.such.key', {}, a.header).expect(404);
    expect(nf.body.code).toBe('SETTING_NOT_FOUND');
    const ro = await adminPut('otp.limits', DEFAULTS['otp.limits'], a.header).expect(403);
    expect(ro.body.code).toBe('SETTING_READ_ONLY');
    expect((await adminGet(a.header)).body['otp.limits']).toEqual(DEFAULTS['otp.limits']);
  });

  it('public endpoint exposes exactly 3 keys with cache-control; version-policy endpoint matches', async () => {
    const a = await bearer('super_admin');
    await adminPut('app.versionPolicy', { minSupportedBuild: 42 }, a.header).expect(200);
    const res = await request(server()).get('/api/settings/public').expect(200);
    expect(Object.keys(res.body).sort()).toEqual([...PUBLIC_KEYS].sort());
    expect(Object.keys(res.body).some((k) => k.startsWith('sms') || k.startsWith('otp'))).toBe(false);
    expect(res.body['app.versionPolicy']).toEqual({ minSupportedBuild: 42 });
    expect(res.headers['cache-control']).toBe('public, max-age=60');
    const vp = await request(server()).get('/api/app/version-policy').expect(200);
    expect(vp.body).toEqual({ minSupportedBuild: 42 });
    expect(vp.headers['cache-control']).toBe('public, max-age=60');
  });

  describe('role gating', () => {
    it('super_admin and users_admin: 200 on GET and PUT', async () => {
      for (const role of ALLOWED) {
        const a = await bearer(role);
        await adminGet(a.header).expect(200);
        await adminPut('app.versionPolicy', { minSupportedBuild: 1 }, a.header).expect(200);
      }
    });
    it('every other role (staff and end users): 403 FORBIDDEN_POLICY on GET and PUT, and nothing is written', async () => {
      await adminPut('app.versionPolicy', { minSupportedBuild: 5 }, (await bearer('super_admin')).header).expect(200);
      for (const role of ROLES.filter((r) => !ALLOWED.includes(r))) {
        const a = await bearer(role);
        const g = await adminGet(a.header);
        expect([role, g.status, g.body.code]).toEqual([role, 403, 'FORBIDDEN_POLICY']);
        const p = await adminPut('app.versionPolicy', { minSupportedBuild: 99 }, a.header);
        expect([role, p.status, p.body.code]).toEqual([role, 403, 'FORBIDDEN_POLICY']);
      }
      expect((await request(server()).get('/api/app/version-policy')).body.minSupportedBuild).toBe(5);
    });
    it('anonymous 401; pending and rejected staff 403 ACCOUNT_NOT_APPROVED', async () => {
      await request(server()).get('/api/admin/settings').expect(401);
      await request(server()).put('/api/admin/settings/app.versionPolicy').send({ value: { minSupportedBuild: 1 } }).expect(401);
      for (const status of ['pending_review', 'rejected'] as const) {
        const a = await bearer('super_admin', status);
        expect((await adminGet(a.header).expect(403)).body.code).toBe('ACCOUNT_NOT_APPROVED');
        expect((await adminPut('app.versionPolicy', { minSupportedBuild: 1 }, a.header).expect(403)).body.code).toBe('ACCOUNT_NOT_APPROVED');
      }
    });
    it('public endpoints need no token', async () => {
      await request(server()).get('/api/settings/public').expect(200);
      await request(server()).get('/api/app/version-policy').expect(200);
    });
  });

  it('a corrupted stored value is ignored: defaults are served (HTTP 200)', async () => {
    const a = await bearer('super_admin');
    await model.updateOne({ key: 'documents.limits' }, { $set: { value: { other: { maxBytes: -1, mime: ['x'] } } } }, { upsert: true });
    await model.updateOne({ key: 'contact.info' }, { $set: { value: 'garbage' } }, { upsert: true });
    clearCache();
    const res = await adminGet(a.header).expect(200);
    expect(res.body['documents.limits']).toEqual(DEFAULTS['documents.limits']);
    expect(res.body['contact.info']).toEqual(DEFAULTS['contact.info']);
    expect((await request(server()).get('/api/settings/public').expect(200)).body['documents.limits']).toEqual(DEFAULTS['documents.limits']);
  });

  it('cache: a change made behind the API (e.g. by another instance) may be stale within the 30 s TTL, then visible', async () => {
    const a = await bearer('super_admin');
    await adminPut('app.versionPolicy', { minSupportedBuild: 10 }, a.header).expect(200);
    expect((await request(server()).get('/api/app/version-policy')).body.minSupportedBuild).toBe(10);
    await model.updateOne({ key: 'app.versionPolicy' }, { $set: { value: { minSupportedBuild: 11 } } });
    expect((await request(server()).get('/api/app/version-policy')).body.minSupportedBuild).toBe(10); // stale by design
    clearCache(); // stands in for the TTL elapsing
    expect((await request(server()).get('/api/app/version-policy')).body.minSupportedBuild).toBe(11);
  });

  it('concurrent sets of one key (first write races on the unique index) leave exactly one valid document', async () => {
    const a = await bearer('super_admin');
    await model.deleteMany({ key: 'sms.limits' });
    clearCache();
    const variants = Array.from({ length: 12 }, (_, i) => {
      const v = structuredClone(DEFAULTS['sms.limits']) as Record<string, any>;
      v.perTemplate['SMS-03'].dailyCap = i + 1;
      return v;
    });
    const auditCount = async () => (await audit.list({ action: 'settings.update', targetId: 'sms.limits' }, { page: 1, pageSize: 100 })).length;
    const before = await auditCount();
    const results = await Promise.all(variants.map((v) => adminPut('sms.limits', v, a.header)));
    expect(results.map((r) => r.status)).toEqual(variants.map(() => 200));
    expect(await model.countDocuments({ key: 'sms.limits' })).toBe(1);
    const final = (await adminGet(a.header).expect(200)).body['sms.limits'];
    expect(variants.map((v) => v.perTemplate['SMS-03'].dailyCap)).toContain(final.perTemplate['SMS-03'].dailyCap);
    expect(final.perTemplate['SMS-01']).toEqual(DEFAULTS['sms.limits'].perTemplate['SMS-01']);
    expect((await auditCount()) - before).toBe(12);
  });
});
