import { Global, Module, type INestApplication } from '@nestjs/common';
import { getConnectionToken, getModelToken } from '@nestjs/mongoose';
import { Test } from '@nestjs/testing';
import type Redis from 'ioredis';
import type { Connection, Model } from 'mongoose';
import request from 'supertest';
import { z } from 'zod';
import { AuditModule } from '../src/audit/audit.module';
import { AuditService } from '../src/audit/audit.service';
import { AuthModule } from '../src/auth/auth.module';
import { SessionStore } from '../src/auth/session.store';
import { TokenService } from '../src/auth/token.service';
import { ConfigModule, ENV } from '../src/config/config.module';
import { loadEnv, type Env } from '../src/config/env';
import { configureApp } from '../src/configure-app';
import { City } from '../src/geo/city.schema';
import { GeoModule } from '../src/geo/geo.module';
import { loadGeoData, seedGeo } from '../src/geo/geo-seed';
import { Province } from '../src/geo/province.schema';
import { Sport } from '../src/geo/sport.schema';
import { RedisModule } from '../src/redis/redis.module';
import { REDIS } from '../src/redis/redis.token';
import { ROLES, type AccountStatus, type Role } from '../src/users/account-status';
import { UsersService } from '../src/users/users.service';
import { loadTestEnv } from './helpers/env';
import { connectTestMongo, dropTestDb } from './helpers/mongo';
import { TEST_DBS, connectTestRedis, dropTestRedis, testRedisUrl } from './helpers/redis';

loadTestEnv();
process.env.REDIS_URL = testRedisUrl(TEST_DBS.geo);

const HEX = z.string().regex(/^[0-9a-f]{24}$/);
const Ref = z.strictObject({ id: HEX, name: z.string().min(1) });
const SportRow = z.strictObject({ id: HEX, name: z.string(), slug: z.string(), active: z.boolean(), order: z.number().int() });
const CityRow = z.strictObject({ id: HEX, name: z.string(), provinceId: HEX });
const sys = { id: null, role: null };
const root = { id: 'root1', role: 'super_admin' as const };
const ALLOWED: Role[] = ['super_admin', 'users_admin'];
const CACHE = 'public, max-age=300';
let seq = 0;

describe('Geo and sports catalog (real Mongo + Redis, full HTTP stack)', () => {
  let conn: Connection;
  let app: INestApplication;
  let users: UsersService;
  let sessions: SessionStore;
  let tokens: TokenService;
  let audit: AuditService;
  let adminRedis: Redis;
  let provinceModel: Model<Province>;
  let cityModel: Model<City>;
  let sportModel: Model<Sport>;
  const server = () => app.getHttpServer();

  async function bearer(role: Role, status: AccountStatus = 'approved') {
    seq += 1;
    const u = await users.create({
      nationalId: String(2400000000 + seq),
      mobile: `0916${String(3000000 + seq).padStart(7, '0')}`,
      passwordHash: 'hash-dummy-never-shown',
      role,
      firstName: 'Sara',
      lastName: 'Karimi',
    });
    if (status !== 'unverified') {
      await users.setStatus(u.id, 'pending_review', sys);
      if (status === 'approved') await users.setStatus(u.id, 'approved', root);
    }
    const { sid } = await sessions.create(u.id, { ua: 'jest', ip: '127.0.0.1' });
    return { id: u.id, header: { Authorization: `Bearer ${tokens.signAccess(u, sid)}` } };
  }

  beforeAll(async () => {
    adminRedis = await connectTestRedis(TEST_DBS.geo);
    conn = await connectTestMongo('geo');
    @Global()
    @Module({ providers: [{ provide: getConnectionToken(), useValue: conn }], exports: [getConnectionToken()] })
    class TestMongoModule {}
    const mod = await Test.createTestingModule({ imports: [ConfigModule, RedisModule, TestMongoModule, AuditModule, AuthModule, GeoModule] })
      .overrideProvider(ENV)
      .useValue(loadEnv(process.env) as Env)
      .compile();
    app = mod.createNestApplication({ logger: false });
    configureApp(app, loadEnv(process.env));
    await app.init();
    users = app.get(UsersService);
    sessions = app.get(SessionStore);
    tokens = app.get(TokenService);
    audit = app.get(AuditService);
    provinceModel = app.get(getModelToken(Province.name));
    cityModel = app.get(getModelToken(City.name));
    sportModel = app.get(getModelToken(Sport.name));
    await Promise.all([provinceModel.init(), cityModel.init(), sportModel.init()]);
    const redis = app.get<Redis>(REDIS);
    if (redis.status !== 'ready') await new Promise<void>((ok) => redis.once('ready', () => ok()));
    expect(redis.options.db).toBe(TEST_DBS.geo);
  });
  afterAll(async () => {
    try {
      await app?.close();
    } finally {
      await dropTestRedis(adminRedis);
      await dropTestDb(conn);
    }
  });

  describe('seed', () => {
    it('seeds the real dataset, a second run changes nothing, and admin edits survive a re-run', async () => {
      const data = loadGeoData();
      const first = await seedGeo(conn);
      expect(first.provinces).toEqual({ inserted: 31, existing: 0 });
      expect(first.cities).toEqual({ inserted: data.cities.length, existing: 0, conflicts: 0 });
      expect(first.sports).toEqual({ inserted: 13, existing: 0, conflicts: 0 });
      const before = [await provinceModel.countDocuments(), await cityModel.countDocuments(), await sportModel.countDocuments()];
      expect(before).toEqual([31, data.cities.length, 13]);

      await sportModel.updateOne({ slug: 'karate' }, { $set: { name: 'کاراته (ویرایش)', active: false } });
      const again = await seedGeo(conn);
      expect(again.provinces).toEqual({ inserted: 0, existing: 31 });
      expect(again.cities).toEqual({ inserted: 0, existing: data.cities.length, conflicts: 0 });
      expect(again.sports).toEqual({ inserted: 0, existing: 13, conflicts: 0 });
      expect(again.rekeyed).toBe(1); // the raw name edit above left a stale searchKey; the name itself is untouched
      expect([await provinceModel.countDocuments(), await cityModel.countDocuments(), await sportModel.countDocuments()]).toEqual(before);
      expect(await sportModel.findOne({ slug: 'karate' }).lean()).toMatchObject({ name: 'کاراته (ویرایش)', active: false });
      await sportModel.updateOne({ slug: 'karate' }, { $set: { name: 'کاراته', searchKey: 'کاراته', active: true } });
    });
  });

  describe('re-key', () => {
    it('rewrites only stale searchKeys, never names (admin edits survive)', async () => {
      const shiraz = (await cityModel.findOne({ name: 'شیراز' }).lean())!;
      await cityModel.updateOne({ _id: shiraz._id }, { $set: { searchKey: 'stale old key' } });
      const edited = (await cityModel.findOne({ name: 'اصفهان' }).lean())!;
      await cityModel.updateOne({ _id: edited._id }, { $set: { name: 'نام ویرایش‌شده با فاصله' } });
      const report = await seedGeo(conn);
      expect(report.rekeyed).toBe(2);
      expect((await cityModel.findById(shiraz._id).lean())!.searchKey).toBe('شیراز');
      const after = (await cityModel.findById(edited._id).lean())!;
      expect(after.name).toBe('نام ویرایش‌شده با فاصله');
      expect(after.searchKey).toBe('نامویرایششدهبافاصله');
      expect((await seedGeo(conn)).rekeyed).toBe(0);
    });
  });

  describe('public endpoints', () => {
    it('GET /geo/provinces: 31 provinces, exact shape, Persian alphabetical, public cache header, no auth', async () => {
      const res = await request(server()).get('/api/geo/provinces').expect(200);
      expect(res.headers['cache-control']).toBe(CACHE);
      const list = z.array(Ref).parse(res.body);
      expect(list).toHaveLength(31);
      const names = list.map((p) => p.name);
      expect(names).toEqual([...names].sort(new Intl.Collator('fa').compare));
      expect(names[0]).toBe('آذربایجان شرقی');
      expect(names).toContain('تهران');
    });

    it('GET /geo/provinces/:id/cities: only that province, sorted, cache header; ?q= searches with normalisation', async () => {
      const provinces = z.array(Ref).parse((await request(server()).get('/api/geo/provinces')).body);
      const fars = provinces.find((p) => p.name === 'فارس')!;
      const tehran = provinces.find((p) => p.name === 'تهران')!;
      const res = await request(server()).get(`/api/geo/provinces/${fars.id}/cities`).expect(200);
      expect(res.headers['cache-control']).toBe(CACHE);
      const cities = z.array(Ref).parse(res.body);
      expect(cities.length).toBeGreaterThan(50);
      const names = cities.map((c) => c.name);
      expect(names).toContain('شیراز');
      expect(names).not.toContain('کرج');
      expect(names).toEqual([...names].sort(new Intl.Collator('fa').compare));
      const tehranNames = z.array(Ref).parse((await request(server()).get(`/api/geo/provinces/${tehran.id}/cities`).expect(200)).body).map((c) => c.name);
      expect(tehranNames).toContain('تهران');
      expect(tehranNames).not.toContain('شیراز');

      const q = z.array(Ref).parse((await request(server()).get(`/api/geo/provinces/${fars.id}/cities`).query({ q: 'شیر' }).expect(200)).body);
      expect(q.map((c) => c.name)).toContain('شیراز');
      expect(q.length).toBeLessThan(cities.length);
      // Arabic yeh typed by the user still matches
      const arabic = z.array(Ref).parse((await request(server()).get(`/api/geo/provinces/${fars.id}/cities`).query({ q: 'شيراز' }).expect(200)).body);
      expect(arabic.map((c) => c.name)).toContain('شیراز');
      expect(z.array(Ref).parse((await request(server()).get(`/api/geo/provinces/${fars.id}/cities`).query({ q: '.*' }).expect(200)).body)).toEqual([]);
    });

    it('unknown or malformed province id: 404 NOT_FOUND', async () => {
      for (const id of ['000000000000000000000000', 'abc', 'zzzzzzzzzzzzzzzzzzzzzzzz']) {
        const r = await request(server()).get(`/api/geo/provinces/${id}/cities`).expect(404);
        expect(r.body.code).toBe('NOT_FOUND');
      }
    });

    it('GET /sports: active only, sorted by Persian name, exact shape', async () => {
      const res = await request(server()).get('/api/sports').expect(200);
      expect(res.headers['cache-control']).toBe(CACHE);
      const list = z.array(Ref).parse(res.body);
      expect(list).toHaveLength(13);
      const names = list.map((s) => s.name);
      expect(names).toEqual([...names].sort(new Intl.Collator('fa').compare));
      expect(names).toEqual(expect.arrayContaining(['تکواندو', 'سایر', 'ووشو']));
    });
  });

  describe('admin sports', () => {
    it('create (normalised, searchKey stored), list shows inactive, deactivate hides from public, reactivate shows again; audited with id-only meta', async () => {
      const a = await bearer('super_admin');
      const created = await request(server()).post('/api/admin/sports').set(a.header).send({ name: '  پيلاتس   ' }).expect(201);
      const sport = SportRow.parse(created.body);
      expect(sport).toMatchObject({ name: 'پیلاتس', active: true });
      expect(sport.slug).toBe(`sport-${sport.id}`);
      expect(created.headers['cache-control']).toBe('no-store');
      expect(await sportModel.findById(sport.id).lean()).toMatchObject({ searchKey: 'پیلاتس' });

      const off = await request(server()).put(`/api/admin/sports/${sport.id}/active`).set(a.header).send({ active: false }).expect(200);
      expect(SportRow.parse(off.body).active).toBe(false);
      const pub = z.array(Ref).parse((await request(server()).get('/api/sports')).body);
      expect(pub.map((s) => s.id)).not.toContain(sport.id);
      const adminList = z.array(SportRow).parse((await request(server()).get('/api/admin/sports').set(a.header).expect(200)).body);
      expect(adminList.find((s) => s.id === sport.id)?.active).toBe(false);
      expect(adminList.length).toBeGreaterThanOrEqual(14);

      await request(server()).put(`/api/admin/sports/${sport.id}/active`).set(a.header).send({ active: true }).expect(200);
      expect(z.array(Ref).parse((await request(server()).get('/api/sports')).body).map((s) => s.id)).toContain(sport.id);

      const rows = await audit.list({ targetType: 'sport', targetId: sport.id }, { page: 1, pageSize: 20 });
      expect(rows.map((r) => r.action).sort()).toEqual(['catalog.sport.create', 'catalog.sport.set_active', 'catalog.sport.set_active']);
      for (const r of rows) {
        expect(r).toMatchObject({ actorId: a.id, actorRole: 'super_admin' });
        expect(r.meta).toEqual({ id: sport.id });
      }
    });

    it('rename and reorder; explicit slug; duplicates are 409 with Persian codes (name, normalised name, slug)', async () => {
      const a = await bearer('users_admin');
      const x = SportRow.parse((await request(server()).post('/api/admin/sports').set(a.header).send({ name: 'اسکواش', slug: 'squash' }).expect(201)).body);
      expect(x.slug).toBe('squash');
      const renamed = await request(server()).put(`/api/admin/sports/${x.id}`).set(a.header).send({ name: 'اسکواش ۲', order: 40 }).expect(200);
      expect(SportRow.parse(renamed.body)).toMatchObject({ name: 'اسکواش ۲', order: 40 });

      const dupName = await request(server()).post('/api/admin/sports').set(a.header).send({ name: 'تکواندو' }).expect(409);
      expect(dupName.body.code).toBe('SPORT_NAME_TAKEN');
      expect(typeof dupName.body.message).toBe('string');
      const dupNorm = await request(server()).post('/api/admin/sports').set(a.header).send({ name: 'كاراته ' }).expect(409);
      expect(dupNorm.body.code).toBe('SPORT_NAME_TAKEN');
      expect((await request(server()).post('/api/admin/sports').set(a.header).send({ name: 'سنگ نوردی', slug: 'squash' }).expect(409)).body.code).toBe('SPORT_SLUG_TAKEN');
      expect((await request(server()).put(`/api/admin/sports/${x.id}`).set(a.header).send({ name: 'جودو' }).expect(409)).body.code).toBe('SPORT_NAME_TAKEN');
      expect(await sportModel.countDocuments({ name: 'تکواندو' })).toBe(1);
    });

    it('empty PUT body is 400 and writes no audit row; a name fold-duplicate (ZWNJ vs space) is 409', async () => {
      const a = await bearer('super_admin');
      const x = SportRow.parse((await request(server()).post('/api/admin/sports').set(a.header).send({ name: 'تیر‌وکمان' }).expect(201)).body);
      const before = (await audit.list({ targetId: x.id }, { page: 1, pageSize: 20 })).length;
      expect((await request(server()).put(`/api/admin/sports/${x.id}`).set(a.header).send({}).expect(400)).body.code).toBe('VALIDATION_FAILED');
      expect((await audit.list({ targetId: x.id }, { page: 1, pageSize: 20 })).length).toBe(before);
      expect((await request(server()).post('/api/admin/sports').set(a.header).send({ name: 'تیر وکمان' }).expect(409)).body.code).toBe('SPORT_NAME_TAKEN');
      expect((await sportModel.findById(x.id).lean())!.name).toBe('تیر‌وکمان');
    });

    it('validation and ids: short name, bad slug, extra field, bad order -> 400; malformed or unknown id -> 404', async () => {
      const a = await bearer('super_admin');
      for (const body of [{ name: 'ا' }, { name: 'x'.repeat(61) }, { name: 'x'.repeat(61), slug: 'ok' }, { name: 'ورزش', slug: 'Bad Slug' }, { name: 'ورزش', extra: 1 }, {}]) {
        const r = await request(server()).post('/api/admin/sports').set(a.header).send(body).expect(400);
        expect(r.body.code).toBe('VALIDATION_FAILED');
      }
      expect((await request(server()).put('/api/admin/sports/000000000000000000000000').set(a.header).send({ name: 'ورزش جدید' }).expect(404)).body.code).toBe('NOT_FOUND');
      expect((await request(server()).put('/api/admin/sports/nope/active').set(a.header).send({ active: true }).expect(404)).body.code).toBe('NOT_FOUND');
      const any = (await sportModel.findOne().lean())!._id;
      await request(server()).put(`/api/admin/sports/${any}`).set(a.header).send({ order: 10000 }).expect(400);
      await request(server()).put(`/api/admin/sports/${any}/active`).set(a.header).send({ active: 'yes' }).expect(400);
    });
  });

  describe('admin cities', () => {
    it('create in a province (public list picks it up), rename, duplicates 409, unknown province 404, audited', async () => {
      const a = await bearer('super_admin');
      const provinces = z.array(Ref).parse((await request(server()).get('/api/geo/provinces')).body);
      const yazd = provinces.find((p) => p.name === 'یزد')!;
      const created = await request(server()).post('/api/admin/cities').set(a.header).send({ provinceId: yazd.id, name: ' شهرك آزمون ' }).expect(201);
      const city = CityRow.parse(created.body);
      expect(city).toMatchObject({ name: 'شهرک آزمون', provinceId: yazd.id });
      const names = z.array(Ref).parse((await request(server()).get(`/api/geo/provinces/${yazd.id}/cities`)).body).map((c) => c.name);
      expect(names).toContain('شهرک آزمون');

      const renamed = CityRow.parse((await request(server()).put(`/api/admin/cities/${city.id}`).set(a.header).send({ name: 'شهرک نو' }).expect(200)).body);
      expect(renamed.name).toBe('شهرک نو');

      expect((await request(server()).post('/api/admin/cities').set(a.header).send({ provinceId: yazd.id, name: 'شهرک نو' }).expect(409)).body.code).toBe('CITY_NAME_TAKEN');
      expect((await request(server()).put(`/api/admin/cities/${city.id}`).set(a.header).send({ name: 'یزد' }).expect(409)).body.code).toBe('CITY_NAME_TAKEN');
      // the same name in another province is fine
      const other = provinces.find((p) => p.name === 'قم')!;
      await request(server()).post('/api/admin/cities').set(a.header).send({ provinceId: other.id, name: 'شهرک نو' }).expect(201);

      expect((await request(server()).post('/api/admin/cities').set(a.header).send({ provinceId: '000000000000000000000000', name: 'جایی' }).expect(404)).body.code).toBe('NOT_FOUND');
      expect((await request(server()).post('/api/admin/cities').set(a.header).send({ provinceId: 'x', name: 'جایی' }).expect(404)).body.code).toBe('NOT_FOUND');
      expect((await request(server()).put('/api/admin/cities/000000000000000000000000').set(a.header).send({ name: 'جایی' }).expect(404)).body.code).toBe('NOT_FOUND');
      await request(server()).post('/api/admin/cities').set(a.header).send({ provinceId: yazd.id, name: 'ب' }).expect(400);
      // ZWNJ vs space fold to the same key
      await request(server()).post('/api/admin/cities').set(a.header).send({ provinceId: yazd.id, name: 'آزمون‌شهر' }).expect(201);
      expect((await request(server()).post('/api/admin/cities').set(a.header).send({ provinceId: yazd.id, name: 'آزمون شهر' }).expect(409)).body.code).toBe('CITY_NAME_TAKEN');

      const rows = await audit.list({ targetType: 'city', targetId: city.id }, { page: 1, pageSize: 10 });
      expect(rows.map((r) => r.action).sort()).toEqual(['catalog.city.create', 'catalog.city.update']);
      for (const r of rows) expect(r.meta).toEqual({ id: city.id });
    });
  });

  describe('permissions', () => {
    it('only super_admin and users_admin pass; every other role is 403 FORBIDDEN_POLICY on every admin route and nothing is written', async () => {
      const sportCount = await sportModel.countDocuments();
      const cityCount = await cityModel.countDocuments();
      const province = (await provinceModel.findOne().lean())!._id;
      const sport = (await sportModel.findOne().lean())!._id;
      const city = (await cityModel.findOne().lean())!._id;
      const calls = (h: Record<string, string>) => [
        request(server()).get('/api/admin/sports').set(h),
        request(server()).post('/api/admin/sports').set(h).send({ name: 'ورزش ممنوع' }),
        request(server()).put(`/api/admin/sports/${sport}`).set(h).send({ name: 'ورزش ممنوع' }),
        request(server()).put(`/api/admin/sports/${sport}/active`).set(h).send({ active: false }),
        request(server()).post('/api/admin/cities').set(h).send({ provinceId: String(province), name: 'شهر ممنوع' }),
        request(server()).put(`/api/admin/cities/${city}`).set(h).send({ name: 'شهر ممنوع' }),
      ];
      for (const role of ROLES.filter((r) => !ALLOWED.includes(r))) {
        const a = await bearer(role);
        for (const c of calls(a.header)) {
          const res = await c;
          expect([role, res.status, res.body.code]).toEqual([role, 403, 'FORBIDDEN_POLICY']);
        }
      }
      for (const role of ALLOWED) {
        const a = await bearer(role);
        expect((await request(server()).get('/api/admin/sports').set(a.header)).status).toBe(200);
      }
      expect(await sportModel.countDocuments()).toBe(sportCount);
      expect(await cityModel.countDocuments()).toBe(cityCount);
      expect(await cityModel.countDocuments({ name: 'شهر ممنوع' })).toBe(0);
    });

    it('anonymous 401; pending staff 403 ACCOUNT_NOT_APPROVED', async () => {
      await request(server()).get('/api/admin/sports').expect(401);
      await request(server()).post('/api/admin/cities').send({}).expect(401);
      const a = await bearer('super_admin', 'pending_review');
      expect((await request(server()).get('/api/admin/sports').set(a.header).expect(403)).body.code).toBe('ACCOUNT_NOT_APPROVED');
    });
  });
});
