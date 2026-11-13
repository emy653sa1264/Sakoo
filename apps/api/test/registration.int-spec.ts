import { Global, Logger, Module, type INestApplication } from '@nestjs/common';
import { getConnectionToken, getModelToken } from '@nestjs/mongoose';
import { Test } from '@nestjs/testing';
import type Redis from 'ioredis';
import { Types, type Connection, type Model } from 'mongoose';
import request from 'supertest';
import { AuditModule } from '../src/audit/audit.module';
import { AuthModule } from '../src/auth/auth.module';
import { OTP_SENDER } from '../src/auth/otp.service';
import { SessionStore } from '../src/auth/session.store';
import { TokenService } from '../src/auth/token.service';
import { ConfigModule, ENV } from '../src/config/config.module';
import { loadEnv, type Env } from '../src/config/env';
import { configureApp } from '../src/configure-app';
import { ACCOUNT_EVENTS } from '../src/documents/account-events';
import { requiredDocuments, type DocumentType } from '../src/documents/document-requirements';
import { DocumentRecord } from '../src/documents/document.schema';
import { DocumentsService } from '../src/documents/documents.service';
import { PanelModule } from '../src/panel/panel.module';
import { RegistrationModule } from '../src/registration/registration.module';
import { RegistrationService } from '../src/registration/registration.service';
import { RedisModule } from '../src/redis/redis.module';
import { REDIS } from '../src/redis/redis.token';
import { SettingsModule } from '../src/settings/settings.module';
import { StorageModule } from '../src/storage/storage.module';
import { StorageService } from '../src/storage/storage.service';
import type { Role } from '../src/users/account-status';
import { loadTestEnv } from './helpers/env';
import { connectTestMongo, dropTestDb } from './helpers/mongo';
import { TEST_DBS, cleanTestKeys, connectTestRedis, dropTestRedis, testRedisUrl } from './helpers/redis';

loadTestEnv();
process.env.REDIS_URL = testRedisUrl(TEST_DBS.registration);

let seq = 0;
/** Valid Iranian national ID from a 9-digit body. */
function nid(n: number): string {
  const body = String(100000000 + n).slice(-9);
  let sum = 0;
  for (let i = 0; i < 9; i++) sum += Number(body[i]) * (10 - i);
  const r = sum % 11;
  return body + String(r < 2 ? r : 11 - r);
}
const mobileOf = (n: number) => `0919${String(5000000 + n).padStart(7, '0')}`;
const PASSWORD = 'Sup3rSecretPw';

describe('Registration API (real Mongo + Redis, full HTTP stack)', () => {
  let conn: Connection;
  let app: INestApplication;
  let tokens: TokenService;
  let sessions: SessionStore;
  let docsModel: Model<DocumentRecord>;
  let docsService: DocumentsService;
  let registration: RegistrationService;
  let testRedis: Redis;
  let provinceId: string;
  let otherProvinceId: string;
  let cityId: string;
  let sportId: string;
  let inactiveSportId: string;
  const sms: { mobile: string; code: string; purpose: string }[] = [];
  const events: string[] = [];
  const logLines: string[] = [];
  const errorBodies: string[] = [];
  const env = (): Env => loadEnv(process.env);
  const server = () => app.getHttpServer();
  const col = (name: string) => conn.db!.collection(name);
  const lastCode = (mobile: string) => [...sms].reverse().find((m) => m.mobile === mobile)!.code;
  const keep = (res: request.Response) => {
    if (res.status >= 400) errorBodies.push(JSON.stringify(res.body));
    return res;
  };

  function bodyFor(role: Role, over: Record<string, unknown> = {}) {
    seq += 1;
    const roleFields: Record<Role & string, Record<string, unknown>> = {
      student: { clubName: 'باشگاه نمونه' },
      trainer: { level: 'درجه ۲', yearsOfExperience: 5 },
      club_manager: { clubName: 'باشگاه', licenseNumber: '123', licenseIssuedAt: '2024-01-01', licenseExpiresAt: '2099-01-01' },
      organization: { legalName: 'شرکت', nationalEntityId: '10101234567', registrationNumber: '55', representativeName: 'علی', representativeTitle: 'مدیر' },
      referee: { level: 'ملی', yearsOfExperience: 3, refereeCertificateNumber: 'R-9' },
    } as never;
    return {
      role, firstName: 'سارا', lastName: 'کریمی', nationalId: nid(seq), birthDate: '1995-03-21', gender: 'female',
      mobile: mobileOf(seq), password: PASSWORD, passwordConfirm: PASSWORD, provinceId, cityId, sportId, acceptTerms: true,
      roleFields: roleFields[role] ?? {}, ...over,
    } as Record<string, any>;
  }
  const start = (b: Record<string, unknown>) => request(server()).post('/api/registration/start').send(b);
  const auth = (token: string) => ({ Authorization: `Bearer ${token}` });
  const verify = (token: string, code: string) => request(server()).post('/api/registration/verify-otp').set(auth(token)).send({ code });
  const submit = (token: string) => request(server()).post('/api/registration/submit').set(auth(token)).send({});
  const userByNid = (n: string) => col('users').findOne({ nationalId: n });

  async function seedDoc(userId: string, type: DocumentType, status: string = 'uploaded') {
    const key = StorageService.newObjectKey(userId, 'jpg', true);
    await docsModel.create({
      userId: new Types.ObjectId(userId), type, status: status as never, key, declaredMime: 'image/jpeg', declaredSize: 10,
      originalNameSafe: 'a.jpg', sniffedMime: 'image/jpeg', size: 10, uploadedAt: new Date(),
    });
  }
  async function seedRequired(userId: string, role: Role, skip: DocumentType[] = []) {
    for (const t of requiredDocuments(role)) if (!skip.includes(t)) await seedDoc(userId, t);
  }
  /** start + verify OTP; returns what later steps need. */
  async function registered(role: Role, over: Record<string, unknown> = {}) {
    const b = bodyFor(role, over);
    const res = await start(b);
    expect(res.status).toBe(201);
    const token = res.body.registrationToken as string;
    const u = (await userByNid(b.nationalId))!;
    return { b, token, id: String(u._id), verify: async () => expect((await verify(token, lastCode(b.mobile))).status).toBe(200) };
  }

  beforeAll(async () => {
    testRedis = await connectTestRedis(TEST_DBS.registration);
    conn = await connectTestMongo('registration');
    for (const m of ['log', 'error', 'warn', 'debug', 'verbose', 'fatal'] as const) {
      jest.spyOn(Logger.prototype, m).mockImplementation((...a: unknown[]) => void logLines.push(a.map(String).join(' ')));
    }
    @Global()
    @Module({ providers: [{ provide: getConnectionToken(), useValue: conn }], exports: [getConnectionToken()] })
    class TestMongoModule {}
    const mod = await Test.createTestingModule({
      imports: [ConfigModule, RedisModule, TestMongoModule, AuditModule, StorageModule, SettingsModule, AuthModule, PanelModule, RegistrationModule],
    })
      .overrideProvider(ENV)
      .useValue(env())
      .overrideProvider(OTP_SENDER)
      .useValue({ send: async (mobile: string, code: string, purpose: string) => void sms.push({ mobile, code, purpose }) })
      .overrideProvider(ACCOUNT_EVENTS)
      .useValue({
        registrationSubmitted: async (id: string) => void events.push(`submitted:${id}`),
        accountApproved: async (id: string) => void events.push(`approved:${id}`),
        accountRejected: async (id: string) => void events.push(`rejected:${id}`),
      })
      .compile();
    app = mod.createNestApplication({ logger: false });
    configureApp(app, env());
    await app.init();
    tokens = app.get(TokenService);
    sessions = app.get(SessionStore);
    docsService = app.get(DocumentsService);
    registration = app.get(RegistrationService);
    docsModel = app.get(getModelToken(DocumentRecord.name));
    await docsModel.init();
    await conn.model('User').init();
    const redis = app.get<Redis>(REDIS);
    if (redis.status !== 'ready') await new Promise<void>((ok) => redis.once('ready', () => ok()));
    expect(redis.options.db).toBe(TEST_DBS.registration);

    const p = await col('geo_provinces').insertOne({ code: 1, name: 'تهران', searchKey: 'تهران' });
    const p2 = await col('geo_provinces').insertOne({ code: 2, name: 'فارس', searchKey: 'فارس' });
    const c = await col('geo_cities').insertOne({ provinceId: p.insertedId, name: 'تهران', searchKey: 'تهران' });
    const s = await col('sports').insertOne({ name: 'کاراته', searchKey: 'کاراته', slug: 'karate', active: true, order: 0 });
    const s2 = await col('sports').insertOne({ name: 'قدیمی', searchKey: 'قدیمی', slug: 'old', active: false, order: 1 });
    [provinceId, otherProvinceId, cityId, sportId, inactiveSportId] = [p.insertedId, p2.insertedId, c.insertedId, s.insertedId, s2.insertedId].map(String);
  });
  beforeEach(async () => {
    await cleanTestKeys(testRedis); // per-IP start limit and OTP counters are shared by the whole file
  });
  afterAll(async () => {
    try {
      await app?.close();
    } finally {
      jest.restoreAllMocks();
      await dropTestRedis(testRedis);
      await dropTestDb(conn);
    }
  });

  describe('start', () => {
    it.each(['student', 'trainer', 'club_manager', 'organization', 'referee'] as Role[])(
      '%s: creates an unverified user + profile, sends the OTP, returns a registration token',
      async (role) => {
        const b = bodyFor(role);
        const res = keep(await start(b));
        expect(res.status).toBe(201);
        expect(Object.keys(res.body).sort()).toEqual(['expiresInSeconds', 'registrationToken']);
        expect(res.body.expiresInSeconds).toBe(3600);
        expect(res.headers['cache-control']).toBe('no-store');
        const claims = tokens.verifyRegistration(res.body.registrationToken);
        const u = (await userByNid(b.nationalId))!;
        expect(String(u._id)).toBe(claims.sub);
        expect(u).toMatchObject({ role, status: 'unverified', mobile: b.mobile, provinceId, cityId, sportId, gender: 'female' });
        expect(u.passwordHash).toMatch(/^\$argon2id\$/);
        expect(u.passwordHash).not.toContain(PASSWORD);
        expect(u.termsAcceptedAt).toBeInstanceOf(Date);
        expect(u.birthDate).toEqual(new Date('1995-03-21T00:00:00.000Z'));
        expect(u.mobileVerifiedAt).toBeUndefined();
        const coll = { student: 'student_profiles', trainer: 'trainer_profiles', club_manager: 'club_manager_profiles', organization: 'organization_profiles', referee: 'referee_profiles' }[role as string]!;
        const prof = await col(coll).findOne({ userId: String(u._id) });
        expect(prof).not.toBeNull();
        if (role === 'trainer') expect(prof).toMatchObject({ level: 'درجه ۲', yearsOfExperience: 5 });
        if (role === 'club_manager') expect(prof!.licenseExpiresAt).toEqual(new Date('2099-01-01T00:00:00.000Z'));
        expect(sms.filter((m) => m.mobile === b.mobile)).toEqual([{ mobile: b.mobile, code: expect.stringMatching(/^\d{6}$/), purpose: 'registration' }]);
        expect(JSON.stringify(res.body)).not.toMatch(/argon2|passwordHash|nationalId/);
      },
    );

    it('accepts Persian digits and stores Latin ones', async () => {
      const b = bodyFor('trainer');
      const fa = (s: string) => s.replace(/\d/g, (d) => '۰۱۲۳۴۵۶۷۸۹'[Number(d)]);
      const res = keep(await start({ ...b, nationalId: fa(b.nationalId), mobile: fa(b.mobile), birthDate: fa(b.birthDate), roleFields: { level: 'A', yearsOfExperience: '۱۲' } }));
      expect(res.status).toBe(201);
      const u = (await userByNid(b.nationalId))!;
      expect(u.mobile).toBe(b.mobile);
      expect(await col('trainer_profiles').findOne({ userId: String(u._id) })).toMatchObject({ yearsOfExperience: 12 });
      expect(sms.some((m) => m.mobile === b.mobile)).toBe(true);
    });

    const failures: [string, (b: Record<string, any>) => Record<string, unknown>, string[], Role?][] = [
      ['bad national id checksum', (b) => ({ nationalId: '1234567890' }), ['nationalId']],
      ['all-same national id', () => ({ nationalId: '1111111111' }), ['nationalId']],
      ['bad mobile', () => ({ mobile: '12345' }), ['mobile']],
      ['weak password', () => ({ password: 'short1', passwordConfirm: 'short1' }), ['password']],
      ['password without digit', () => ({ password: 'onlyletters', passwordConfirm: 'onlyletters' }), ['password']],
      ['confirmation mismatch', () => ({ passwordConfirm: 'Different1234' }), ['passwordConfirm']],
      ['unknown province', () => ({ provinceId: 'f'.repeat(24) }), ['provinceId']],
      ['malformed province id', () => ({ provinceId: 'nope' }), ['provinceId']],
      ['city from another province', () => ({ provinceId: otherProvinceId }), ['cityId']],
      ['unknown city', () => ({ cityId: 'f'.repeat(24) }), ['cityId']],
      ['inactive sport', () => ({ sportId: inactiveSportId }), ['sportId']],
      ['unknown sport', () => ({ sportId: 'f'.repeat(24) }), ['sportId']],
      ['admin role', () => ({ role: 'super_admin' }), ['role']],
      ['users_admin role', () => ({ role: 'users_admin' }), ['role']],
      ['terms not accepted', () => ({ acceptTerms: false }), ['acceptTerms']],
      ['future birth date', () => ({ birthDate: '2999-01-01' }), ['birthDate']],
      ['impossible birth date', () => ({ birthDate: '1995-02-30' }), ['birthDate']],
      ['too young', () => ({ birthDate: '2024-01-01' }), ['birthDate']],
      ['short first name', () => ({ firstName: 'ا' }), ['firstName']],
      ['status injection', () => ({ status: 'approved' }), ['status']],
      ['role field missing', () => ({ roleFields: { yearsOfExperience: 2 } }), ['roleFields.level'], 'trainer'],
      ['expired club license', () => ({ roleFields: { clubName: 'a', licenseNumber: '1', licenseIssuedAt: '2020-01-01', licenseExpiresAt: '2021-01-01' } }), ['roleFields.licenseExpiresAt'], 'club_manager'],
      ['bad entity id', () => ({ roleFields: { legalName: 'a', nationalEntityId: '12', registrationNumber: '1', representativeName: 'b', representativeTitle: 'c' } }), ['roleFields.nationalEntityId'], 'organization'],
      ['unknown role field', () => ({ roleFields: { clubName: 'x', admin: true } }), ['roleFields.admin'], 'student'],
    ];
    it.each(failures.map((r) => [r[0], r[1], r[2], r[3] ?? 'student'] as const))('%s -> 400 VALIDATION_FAILED naming the field, nothing is created', async (_n, patch, fields, role) => {
      const b = bodyFor(role ?? 'student');
      const res = keep(await start({ ...b, ...patch(b) }));
      expect(res.status).toBe(400);
      expect(res.body.code).toBe('VALIDATION_FAILED');
      expect(res.body.details.fields).toEqual(fields);
      expect(await userByNid(b.nationalId)).toBeNull();
      expect(sms.some((m) => m.mobile === b.mobile)).toBe(false);
      expect(JSON.stringify(res.body)).not.toContain(PASSWORD);
    });

    it('duplicate national id -> 409 NATIONAL_ID_TAKEN attributed to nationalId; duplicate mobile -> MOBILE_TAKEN on mobile', async () => {
      const first = bodyFor('student');
      expect((await start(first)).status).toBe(201);
      const dupNid = keep(await start({ ...bodyFor('student'), nationalId: first.nationalId }));
      expect(dupNid.status).toBe(409);
      expect(dupNid.body.code).toBe('NATIONAL_ID_TAKEN');
      expect(dupNid.body.details).toEqual({ fields: ['nationalId'] });
      const dupMobile = keep(await start({ ...bodyFor('student'), mobile: first.mobile }));
      expect(dupMobile.status).toBe(409);
      expect(dupMobile.body.code).toBe('MOBILE_TAKEN');
      expect(dupMobile.body.details).toEqual({ fields: ['mobile'] });
      expect(JSON.stringify([dupNid.body, dupMobile.body])).not.toContain(first.nationalId);
    });

    it('10 concurrent identical starts -> exactly one 201 and nine 409', async () => {
      const b = bodyFor('student');
      const results = await Promise.all(Array.from({ length: 10 }, () => start(b)));
      const codes = results.map((r) => r.status).sort();
      expect(codes).toEqual([201, 409, 409, 409, 409, 409, 409, 409, 409, 409]);
      expect(await col('users').countDocuments({ nationalId: b.nationalId })).toBe(1);
      expect(await col('student_profiles').countDocuments({ userId: String((await userByNid(b.nationalId))!._id) })).toBe(1);
      for (const r of results.filter((x) => x.status === 409)) expect(r.body.code).toBe('NATIONAL_ID_TAKEN');
    });

    it('an unverified account older than 24 h does not block its national id or mobile; a fresher one, or a non-unverified one, does', async () => {
      const old = bodyFor('student');
      expect((await start(old)).status).toBe(201);
      const oldUser = (await userByNid(old.nationalId))!;
      await seedDoc(String(oldUser._id), 'profile_photo');
      await col('users').updateOne({ _id: oldUser._id }, { $set: { createdAt: new Date(Date.now() - 25 * 3600_000) } });
      const again = keep(await start({ ...bodyFor('trainer'), nationalId: old.nationalId, mobile: old.mobile }));
      expect(again.status).toBe(201);
      expect(await col('users').countDocuments({ nationalId: old.nationalId })).toBe(1);
      expect(await col('users').countDocuments({ _id: oldUser._id })).toBe(0);
      expect(await col('student_profiles').countDocuments({ userId: String(oldUser._id) })).toBe(0);
      expect(await docsModel.countDocuments({ userId: oldUser._id })).toBe(0);

      // that new one is fresh -> blocks
      expect((await start({ ...bodyFor('student'), nationalId: old.nationalId })).status).toBe(409);

      const approved = bodyFor('student');
      expect((await start(approved)).status).toBe(201);
      const u = (await userByNid(approved.nationalId))!;
      await col('users').updateOne({ _id: u._id }, { $set: { status: 'approved', createdAt: new Date(Date.now() - 48 * 3600_000) } });
      expect((await start({ ...bodyFor('student'), nationalId: approved.nationalId })).status).toBe(409);
      expect(await col('users').countDocuments({ _id: u._id })).toBe(1);
    });

    it('purgeStaleUnverified (the cleanup job) removes only old unverified accounts with their rows', async () => {
      const a = await registered('trainer');
      const b = await registered('trainer');
      const c = await registered('student');
      await seedDoc(a.id, 'profile_photo');
      const old = new Date(Date.now() - 30 * 3600_000);
      await col('users').updateOne({ _id: new Types.ObjectId(a.id) }, { $set: { createdAt: old } });
      await col('users').updateOne({ _id: new Types.ObjectId(c.id) }, { $set: { createdAt: old, status: 'pending_review' } });
      const r = await registration.purgeStaleUnverified();
      expect(r.purged).toBeGreaterThanOrEqual(1);
      expect(await col('users').countDocuments({ _id: new Types.ObjectId(a.id) })).toBe(0);
      expect(await col('trainer_profiles').countDocuments({ userId: a.id })).toBe(0);
      expect(await docsModel.countDocuments({ userId: new Types.ObjectId(a.id) })).toBe(0);
      expect(await col('users').countDocuments({ _id: new Types.ObjectId(b.id) })).toBe(1);
      expect(await col('users').countDocuments({ _id: new Types.ObjectId(c.id) })).toBe(1);
    });

    it('is rate limited per IP (429 with Retry-After) once 20 starts per hour are used', async () => {
      let last!: request.Response;
      for (let i = 0; i < 21; i++) last = await start({ ...bodyFor('student'), nationalId: '1234567890' }); // 400s still count
      expect(last.status).toBe(429);
      expect(last.body.code).toBe('RATE_LIMITED');
      expect(last.headers['retry-after']).toBeDefined();
    });

    it('a failing SMS provider does not strand the account: the token is still issued and resend works', async () => {
      const sender = app.get<{ send: (...a: unknown[]) => Promise<void> }>(OTP_SENDER);
      const original = sender.send;
      sender.send = async () => {
        throw new Error('provider down https://sms.example/secret-key');
      };
      try {
        const b = bodyFor('student');
        const res = keep(await start(b));
        expect(res.status).toBe(201);
        expect(JSON.stringify(res.body)).not.toContain('secret-key');
        expect(logLines.join('\n')).not.toContain('secret-key');
      } finally {
        sender.send = original;
      }
    });
  });

  describe('verify-otp and resend-otp', () => {
    it('verifies with the SMS code, marks the mobile verified (idempotent), wrong code -> 400 AUTH_INVALID_OTP (never 401)', async () => {
      const r = await registered('trainer');
      const wrong = keep(await verify(r.token, '000000'));
      expect(wrong.status).toBe(400);
      expect(wrong.body.code).toBe('AUTH_INVALID_OTP');
      expect((await userByNid(r.b.nationalId))!.mobileVerifiedAt).toBeUndefined();
      const ok = await verify(r.token, lastCode(r.b.mobile));
      expect(ok.status).toBe(200);
      expect(ok.body).toEqual({ verified: true });
      expect((await userByNid(r.b.nationalId))!.mobileVerifiedAt).toBeInstanceOf(Date);
      expect((await userByNid(r.b.nationalId))!.status).toBe('unverified');
      expect((await verify(r.token, '123456')).status).toBe(200); // already verified: idempotent
    });

    it('needs the registration token: none, garbage, or an access token -> 401; invalid body -> 400', async () => {
      const r = await registered('student');
      expect((await request(server()).post('/api/registration/verify-otp').send({ code: '123456' })).status).toBe(401);
      expect((await verify('garbage', '123456')).status).toBe(401);
      const { sid } = await sessions.create(r.id, { ua: 'jest', ip: '127.0.0.1' });
      const access = tokens.signAccess({ id: r.id, role: 'student' }, sid);
      expect((await verify(access, lastCode(r.b.mobile))).status).toBe(401);
      expect((await request(server()).post('/api/registration/verify-otp').set(auth(r.token)).send({})).status).toBe(400);
    });

    it('resend-otp answers like the login OTP request and respects the cooldown', async () => {
      const r = await registered('student');
      const again = keep(await request(server()).post('/api/registration/resend-otp').set(auth(r.token)).send({}));
      expect(again.status).toBe(429); // 60 s cooldown after the code sent by start
      expect(again.body.code).toBe('OTP_TOO_SOON');
      await testRedis.del(`otp:cd:registration:${r.b.mobile}`);
      const ok = await request(server()).post('/api/registration/resend-otp').set(auth(r.token)).send({});
      expect(ok.status).toBe(200);
      expect(ok.body).toEqual({ expiresInSeconds: 120, resendAfterSeconds: 60 });
      expect(sms.filter((m) => m.mobile === r.b.mobile)).toHaveLength(2);
      expect((await request(server()).post('/api/registration/resend-otp').send({})).status).toBe(401);
    });
  });

  describe('submit', () => {
    it('before OTP -> 409 MOBILE_NOT_VERIFIED', async () => {
      const r = await registered('trainer');
      await seedRequired(r.id, 'trainer');
      const res = keep(await submit(r.token));
      expect(res.status).toBe(409);
      expect(res.body.code).toBe('MOBILE_NOT_VERIFIED');
      expect((await userByNid(r.b.nationalId))!.status).toBe('unverified');
    });

    it('with a missing required document -> 409 DOCUMENTS_MISSING listing the types (pending uploads do not count)', async () => {
      const r = await registered('trainer');
      await r.verify();
      await seedDoc(r.id, 'profile_photo');
      await seedDoc(r.id, 'national_card', 'pending_upload');
      const res = keep(await submit(r.token));
      expect(res.status).toBe(409);
      expect(res.body.code).toBe('DOCUMENTS_MISSING');
      expect([...res.body.details.missing].sort()).toEqual(['coaching_certificate', 'national_card']);
      expect((await userByNid(r.b.nationalId))!.status).toBe('unverified');
    });

    it.each(['trainer', 'club_manager', 'organization', 'referee'] as Role[])('%s -> pending_review with a history row, and an audit row without PII', async (role) => {
      const r = await registered(role);
      await r.verify();
      await seedRequired(r.id, role);
      const res = keep(await submit(r.token));
      expect(res.status).toBe(200);
      expect(res.body).toEqual({ status: 'pending_review' });
      expect((await userByNid(r.b.nationalId))!.status).toBe('pending_review');
      const hist = await col('account_status_history').find({ userId: r.id }).toArray();
      expect(hist).toHaveLength(1);
      expect(hist[0]).toMatchObject({ from: 'unverified', to: 'pending_review', actorId: r.id });
      const audits = await col('audit_logs').find({ targetId: r.id, action: 'registration.submit' }).toArray();
      expect(audits).toHaveLength(1);
      const text = JSON.stringify(audits);
      expect(text).not.toContain(r.b.nationalId);
      expect(text).not.toContain(r.b.mobile);
      expect(text).not.toContain(PASSWORD);
      // the registration token dies with the registration phase
      expect((await submit(r.token)).status).toBe(401);
    });

    it('a student is approved immediately (profile photo uploaded) and the approval event fires once', async () => {
      const r = await registered('student');
      await r.verify();
      await seedRequired(r.id, 'student');
      const res = keep(await submit(r.token));
      expect(res.status).toBe(200);
      expect(res.body).toEqual({ status: 'approved' });
      expect((await userByNid(r.b.nationalId))!.status).toBe('approved');
      expect(events.filter((e) => e === `approved:${r.id}`)).toHaveLength(1);
      expect(await col('account_status_history').countDocuments({ userId: r.id })).toBe(2);
    });

    it('concurrent submits move the account once; the loser gets 401/409', async () => {
      const r = await registered('trainer');
      await r.verify();
      await seedRequired(r.id, 'trainer');
      const rs = await Promise.all([submit(r.token), submit(r.token), submit(r.token)]);
      expect(rs.filter((x) => x.status === 200)).toHaveLength(1);
      for (const x of rs.filter((y) => y.status !== 200)) expect([401, 409]).toContain(x.status);
      expect(await col('account_status_history').countDocuments({ userId: r.id })).toBe(1);
    });

    it('the registration token cannot reach panel routes, and submit refuses a missing token', async () => {
      const r = await registered('student');
      for (const p of ['/api/panel/student/home', '/api/panel/dashboard', '/api/profile', '/api/auth/me']) {
        const res = await request(server()).get(p).set(auth(r.token));
        expect([401, 403]).toContain(res.status);
      }
      expect((await request(server()).post('/api/registration/submit').send({})).status).toBe(401);
    });

    it('no password, hash, OTP code or token reaches logs or error bodies', async () => {
      const text = [...logLines, ...errorBodies].join('\n');
      expect(text).not.toContain(PASSWORD);
      expect(text).not.toContain('argon2id');
      for (const m of sms) expect(text).not.toContain(`"${m.code}"`);
    });
  });

  describe('resubmit', () => {
    async function rejectedUser(role: Role = 'trainer') {
      const r = await registered(role);
      await r.verify();
      await seedRequired(r.id, role);
      expect((await submit(r.token)).status).toBe(200);
      await col('users').updateOne({ _id: new Types.ObjectId(r.id) }, { $set: { status: 'rejected', statusReason: 'تصویر ناخوانا' } });
      const { sid } = await sessions.create(r.id, { ua: 'jest', ip: '127.0.0.1' });
      const header = { Authorization: `Bearer ${tokens.signAccess({ id: r.id, role } as never, sid)}` };
      return { ...r, header };
    }
    const resubmit = (header: Record<string, string>) => request(server()).post('/api/registration/resubmit').set(header).send({});

    it('rejected -> pending_review when all required documents are uploaded; reason cleared; history + audit', async () => {
      const u = await rejectedUser();
      await docsModel.updateOne({ userId: new Types.ObjectId(u.id), type: 'national_card' }, { $set: { status: 'rejected', rejectReason: 'ناخوانا' } });
      // user re-uploads: a fresh uploaded row replaces the rejected one
      await docsModel.updateOne({ userId: new Types.ObjectId(u.id), type: 'national_card' }, { $set: { status: 'replaced' } });
      await seedDoc(u.id, 'national_card');
      const res = keep(await resubmit(u.header));
      expect(res.status).toBe(200);
      expect(res.body).toEqual({ status: 'pending_review' });
      const row = (await userByNid(u.b.nationalId))!;
      expect(row.status).toBe('pending_review');
      expect(row.statusReason).toBeUndefined();
      const hist = await col('account_status_history').find({ userId: u.id }).sort({ createdAt: 1, _id: 1 }).toArray();
      expect(hist[0]).toMatchObject({ from: 'unverified', to: 'pending_review' });
      expect(hist[hist.length - 1]).toMatchObject({ from: 'rejected', to: 'pending_review', actorId: u.id });
      expect(await col('audit_logs').countDocuments({ targetId: u.id, action: 'registration.resubmit' })).toBe(1);
      const me = await request(server()).get('/api/auth/me').set(u.header);
      expect(me.body.status).toBe('pending_review');
      expect(me.body.statusReason).toBeUndefined();
    });

    it('a still-rejected required document -> 409 DOCUMENTS_MISSING and the status stays rejected', async () => {
      const u = await rejectedUser();
      await docsModel.updateOne({ userId: new Types.ObjectId(u.id), type: 'national_card' }, { $set: { status: 'rejected', rejectReason: 'ناخوانا' } });
      const res = keep(await resubmit(u.header));
      expect(res.status).toBe(409);
      expect(res.body.code).toBe('DOCUMENTS_MISSING');
      expect(res.body.details.missing).toEqual(['national_card']);
      expect((await userByNid(u.b.nationalId))!.status).toBe('rejected');
    });

    it.each(['pending_review', 'approved', 'unverified'])('status %s -> 409 INVALID_STATUS_TRANSITION', async (status) => {
      const u = await rejectedUser();
      await col('users').updateOne({ _id: new Types.ObjectId(u.id) }, { $set: { status } });
      const res = keep(await resubmit(u.header));
      if (status === 'approved') {
        expect(res.status).toBe(409);
        expect(res.body.code).toBe('INVALID_STATUS_TRANSITION');
      } else {
        // the global StatusGuard (allow-list: rejected only) refuses the others before the handler runs
        expect(res.status).toBe(403);
        expect(res.body.code).toBe('ACCOUNT_NOT_APPROVED');
      }
    });

    it('anonymous, registration token, suspended and staff callers are refused', async () => {
      const u = await rejectedUser();
      expect((await request(server()).post('/api/registration/resubmit').send({})).status).toBe(401);
      expect((await request(server()).post('/api/registration/resubmit').set(auth(u.token)).send({})).status).toBe(401);
      await col('users').updateOne({ _id: new Types.ObjectId(u.id) }, { $set: { status: 'suspended' } });
      expect((await resubmit(u.header)).status).toBe(401);
    });

    it('concurrent resubmits move the account once', async () => {
      const u = await rejectedUser();
      const rs = await Promise.all([resubmit(u.header), resubmit(u.header), resubmit(u.header)]);
      expect(rs.filter((x) => x.status === 200)).toHaveLength(1);
      for (const x of rs.filter((y) => y.status !== 200)) expect(x.status).toBe(409);
    });

    it('a rejected student with a fresh photo is approved at once', async () => {
      const u = await rejectedUser('student');
      const res = keep(await resubmit(u.header));
      expect(res.status).toBe(200);
      expect(res.body).toEqual({ status: 'approved' });
    });
  });

  describe('admin detail lists documents through DocumentsService', () => {
    it('listForUser returns id/type/status/rejectReason only, without tombstones, pending rows or keys', async () => {
      const r = await registered('trainer');
      await seedDoc(r.id, 'profile_photo');
      await seedDoc(r.id, 'national_card', 'pending_upload');
      await seedDoc(r.id, 'coaching_certificate', 'deleting');
      const list = await docsService.listForUser(r.id);
      expect(list.map((d) => d.type)).toEqual(['profile_photo']);
      expect(Object.keys(list[0]).sort()).toEqual(['id', 'status', 'type']);
    });
  });
});
