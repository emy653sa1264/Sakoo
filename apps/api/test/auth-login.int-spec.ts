import { Global, Logger, Module, type INestApplication } from '@nestjs/common';
import { getConnectionToken, getModelToken } from '@nestjs/mongoose';
import { Test } from '@nestjs/testing';
import { hash as argonHash } from '@node-rs/argon2';
import type Redis from 'ioredis';
import { Types, type Connection } from 'mongoose';
import request from 'supertest';
import { AuditModule } from '../src/audit/audit.module';
import { AuditLog } from '../src/audit/audit-log.schema';
import { AuthModule } from '../src/auth/auth.module';
import { OTP_SENDER, OtpService, type OtpSender } from '../src/auth/otp.service';
import { PasswordService } from '../src/auth/password.service';
import { ConfigModule, ENV } from '../src/config/config.module';
import { loadEnv, type Env } from '../src/config/env';
import { configureApp } from '../src/configure-app';
import { RateLimiter } from '../src/redis/rate-limiter';
import { RedisModule } from '../src/redis/redis.module';
import { REDIS } from '../src/redis/redis.token';
import type { AccountStatus } from '../src/users/account-status';
import { UsersService } from '../src/users/users.service';
import { loadTestEnv } from './helpers/env';
import { connectTestMongo, dropTestDb } from './helpers/mongo';
import { TEST_DBS, connectTestRedis, dropTestRedis, scanKeys, testRedisUrl } from './helpers/redis';

loadTestEnv();
process.env.REDIS_URL = testRedisUrl(TEST_DBS.login);

const PASSWORD = 'Correct-Pass-123';
const WRONG = 'Wrong-Pass-999';

/** Valid Iranian national ID (checksum) from a counter. */
function nid(n: number): string {
  const base = String(300000000 + n);
  let sum = 0;
  for (let i = 0; i < 9; i++) sum += Number(base[i]) * (10 - i);
  const r = sum % 11;
  return base + (r < 2 ? r : 11 - r);
}

let seq = 0;
let ipSeq = 0;
const nextIp = () => `10.${(++ipSeq >> 8) & 255}.${ipSeq & 255}.1`;

describe('Login, OTP login, lockout (real Mongo + Redis, full HTTP stack)', () => {
  let conn: Connection;
  let app: INestApplication;
  let users: UsersService;
  let redis: Redis;
  let adminRedis: Redis;
  let otp: OtpService;
  let HASH: string;
  const sent: { mobile: string; code: string; purpose: string }[] = [];
  let sendImpl: OtpSender['send'] = async (mobile, code, purpose) => void sent.push({ mobile, code, purpose });
  const sender: OtpSender = { send: (m, c, p) => sendImpl(m, c, p) };
  const logSpies: jest.SpyInstance[] = [];
  const env = (): Env => loadEnv(process.env);
  const server = () => app.getHttpServer();
  const auditRows = (q: Record<string, unknown>) => conn.model<AuditLog>(AuditLog.name).find(q).lean();
  const countAudit = (action: string) => conn.model<AuditLog>(AuditLog.name).countDocuments({ action });

  async function boot(over: Partial<Env> = {}): Promise<INestApplication> {
    @Global()
    @Module({ providers: [{ provide: getConnectionToken(), useValue: conn }], exports: [getConnectionToken()] })
    class TestMongoModule {}
    const mod = await Test.createTestingModule({ imports: [ConfigModule, RedisModule, TestMongoModule, AuditModule, AuthModule] })
      .overrideProvider(ENV)
      .useValue({ ...env(), ...over })
      .overrideProvider(OTP_SENDER)
      .useValue(sender)
      .compile();
    const a = mod.createNestApplication({ logger: false });
    configureApp(a, { ...env(), ...over });
    await a.init();
    return a;
  }

  async function mkUser(status: AccountStatus = 'approved', extra: { passwordHash?: string } = {}) {
    seq += 1;
    const u = await users.create({
      nationalId: nid(seq),
      mobile: `0913${String(2000000 + seq).padStart(7, '0')}`,
      passwordHash: extra.passwordHash ?? HASH,
      role: 'student',
      firstName: 'Ali',
      lastName: 'Rezaei',
    });
    if (status !== 'unverified') {
      await conn.db!.collection('users').updateOne({ _id: new Types.ObjectId(u.id) }, { $set: { status } });
    }
    return { ...u, status };
  }

  const login = (nationalId: unknown, password: unknown, ip = nextIp(), headers: Record<string, string> = {}) =>
    request(server()).post('/api/auth/login').set('x-forwarded-for', ip).set(headers).send({ nationalId, password });
  const otpRequest = (mobile: unknown, ip = nextIp(), purpose: unknown = 'login') =>
    request(server()).post('/api/auth/otp/request').set('x-forwarded-for', ip).send({ mobile, purpose });
  const otpVerify = (mobile: unknown, code: unknown, ip = nextIp(), purpose: unknown = 'login') =>
    request(server()).post('/api/auth/otp/verify').set('x-forwarded-for', ip).send({ mobile, purpose, code });
  const lastCode = (mobile: string) => sent.filter((s) => s.mobile === mobile).at(-1)!.code;
  const clearCooldown = (mobile: string) => redis.del(`otp:cd:login:${mobile}`);

  /** Everything observable by a client apart from the volatile Date header. */
  const observable = (res: request.Response) => {
    const { date: _d, ...headers } = res.headers;
    return { status: res.status, body: res.body as unknown, headers };
  };

  beforeAll(async () => {
    adminRedis = await connectTestRedis(TEST_DBS.login);
    conn = await connectTestMongo('login');
    HASH = await new PasswordService().hash(PASSWORD);
    for (const m of ['log', 'error', 'warn', 'debug', 'verbose', 'fatal'] as const) {
      logSpies.push(jest.spyOn(Logger.prototype, m).mockImplementation(() => undefined));
    }
    app = await boot();
    users = app.get(UsersService);
    otp = app.get(OtpService);
    redis = app.get<Redis>(REDIS);
    if (redis.status !== 'ready') await new Promise<void>((ok) => redis.once('ready', () => ok()));
    expect(redis.options.db).toBe(TEST_DBS.login);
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
  afterEach(() => {
    jest.restoreAllMocks();
  });

  // restoreAllMocks above also restores the log spies; re-arm them for every test
  beforeEach(() => {
    logSpies.length = 0;
    for (const m of ['log', 'error', 'warn', 'debug', 'verbose', 'fatal'] as const) {
      logSpies.push(jest.spyOn(Logger.prototype, m).mockImplementation(() => undefined));
    }
  });
  const logged = () => JSON.stringify(logSpies.flatMap((s) => s.mock.calls));

  describe('password login: success', () => {
    it('bearer client: body has tokens + exactly the public user fields; /me works; session meta is truncated and normalised', async () => {
      const u = await mkUser();
      const res = await login(u.nationalId, PASSWORD, '::ffff:203.0.113.7', { 'user-agent': 'U'.repeat(500) }).expect(200);
      expect(Object.keys(res.body).sort()).toEqual(['accessToken', 'expiresIn', 'refreshToken', 'user']);
      expect(res.body.user).toEqual({ id: u.id, role: 'student', status: 'approved', firstName: 'Ali', lastName: 'Rezaei' });
      expect(res.body.expiresIn).toBe(900);
      expect(res.headers['cache-control']).toBe('no-store');
      expect(res.headers['set-cookie']).toBeUndefined();
      const me = await request(server()).get('/api/auth/me').set('Authorization', `Bearer ${res.body.accessToken}`).expect(200);
      expect(me.body.id).toBe(u.id);

      const [sid] = await redis.smembers(`user_sessions:${u.id}`);
      const meta = await redis.hgetall(`sess:${sid}`);
      expect(meta.ua).toHaveLength(200);
      expect(meta.ip).toBe('203.0.113.7'); // v4-mapped IPv6 collapsed
      const fresh = await conn.db!.collection('users').findOne({ _id: new Types.ObjectId(u.id) });
      expect(fresh!.lastLoginAt).toBeInstanceOf(Date);
    });

    it('Persian digits in the national ID are normalised', async () => {
      const u = await mkUser();
      const fa = u.nationalId.replace(/[0-9]/g, (d) => '۰۱۲۳۴۵۶۷۸۹'[Number(d)]);
      await login(fa, PASSWORD).expect(200);
    });

    it('web client: tokens only in HttpOnly cookies, none in the body', async () => {
      const u = await mkUser();
      const res = await login(u.nationalId, PASSWORD, nextIp(), { 'x-sakko-client': 'web', 'x-requested-with': 'sakko-web' }).expect(200);
      expect(res.body.accessToken).toBeUndefined();
      expect(res.body.refreshToken).toBeUndefined();
      expect(res.body.user.id).toBe(u.id);
      const cookies = (res.headers['set-cookie'] as unknown as string[]).join('\n');
      expect(cookies).toMatch(/sakko_at=ey[^;]+; Max-Age=2592000; Path=\/api; Expires=[^;]+; HttpOnly; SameSite=Strict/);
      expect(cookies).toMatch(/sakko_rt=ey[^;]+; Max-Age=2592000; Path=\/api\/auth; Expires=[^;]+; HttpOnly; SameSite=Strict/);
      expect(JSON.stringify(res.body)).not.toMatch(/eyJ/);
    });

    it('audits auth.login with actor=user and meta exactly {method:"password"}', async () => {
      const u = await mkUser();
      await login(u.nationalId, PASSWORD).expect(200);
      const rows = await auditRows({ action: 'auth.login', actorId: u.id });
      expect(rows).toHaveLength(1);
      expect(rows[0].meta).toEqual({ method: 'password' });
      expect(JSON.stringify(rows[0])).not.toContain(u.nationalId);
    });

    it('upgrades an outdated password hash on login (and the new hash still verifies)', async () => {
      const weak = await argonHash(PASSWORD, { algorithm: 2, memoryCost: 8192, timeCost: 1, parallelism: 1 });
      const u = await mkUser('approved', { passwordHash: weak });
      await login(u.nationalId, PASSWORD).expect(200);
      const stored = (await conn.db!.collection('users').findOne({ _id: new Types.ObjectId(u.id) }))!.passwordHash as string;
      expect(stored).not.toBe(weak);
      expect(stored).toContain('m=19456');
      await login(u.nationalId, PASSWORD).expect(200);
    });

    it('rejects malformed bodies with VALIDATION_FAILED (types only), unknown fields included', async () => {
      for (const body of [{}, { nationalId: 1234567890, password: PASSWORD }, { nationalId: nid(1), password: ['a'] }, { nationalId: nid(1), password: PASSWORD, extra: 1 }]) {
        const res = await request(server()).post('/api/auth/login').set('x-forwarded-for', nextIp()).send(body).expect(400);
        expect(res.body.code).toBe('VALIDATION_FAILED');
      }
    });
  });

  describe('enumeration safety', () => {
    it('unknown ID, wrong password, bad checksum, empty and over-long passwords are byte-identical 401s, each with ONE argon2 verify', async () => {
      const u = await mkUser();
      const unknown = nid(900000); // valid checksum, no such user
      const verifySpy = jest.spyOn(PasswordService.prototype, 'verify');
      const cases: [string, unknown, unknown][] = [
        ['wrong password', u.nationalId, WRONG],
        ['unknown user', unknown, WRONG],
        ['bad checksum', '1234567890', WRONG],
        ['letters', 'abcdefghij', WRONG],
        ['empty password', u.nationalId, ''],
        ['129-char password', u.nationalId, 'p'.repeat(129)],
        ['400-char password', unknown, 'p'.repeat(400)],
        ['suspended-looking garbage', '', WRONG],
      ];
      const seen: ReturnType<typeof observable>[] = [];
      for (const [name, id, pw] of cases) {
        verifySpy.mockClear();
        const res = await login(id, pw).expect(401);
        expect({ name, calls: verifySpy.mock.calls.length }).toEqual({ name, calls: 1 });
        seen.push(observable(res));
      }
      for (const o of seen) expect(o).toEqual(seen[0]);
      expect(seen[0].body).toEqual({ code: 'AUTH_INVALID_CREDENTIALS', message: expect.any(String) });
      expect(seen[0].headers['set-cookie']).toBeUndefined();
      expect(JSON.stringify(seen[0])).not.toMatch(/exist|ثبت|موجود|یافت/);
    });

    it('the hash comparison itself runs (spy sees the stored hash) for a real user and the DUMMY hash for an unknown one', async () => {
      const u = await mkUser();
      const spy = jest.spyOn(PasswordService.prototype, 'verify');
      await login(u.nationalId, WRONG).expect(401);
      expect(spy.mock.calls[0][0]).toBe(HASH);
      spy.mockClear();
      const dummy = jest.spyOn(PasswordService.prototype, 'verifyAgainstDummy');
      await login(nid(900001), WRONG).expect(401);
      expect(dummy).toHaveBeenCalledTimes(1);
      expect(spy.mock.calls[0][0]).not.toBe(HASH);
    });
  });

  describe('lockout (failures only)', () => {
    const ipKey = (ip: string, id: string) => `rl:login:${ip}:${id}`;

    it('10 wrong passwords lock the identity: the 11th attempt is 429 LOGIN_LOCKED with Retry-After EVEN with the correct password, and no credential work happens', async () => {
      const u = await mkUser();
      const ip = nextIp();
      for (let i = 0; i < 10; i++) await login(u.nationalId, WRONG, ip).expect(401);
      const verifySpy = jest.spyOn(PasswordService.prototype, 'verify');
      const finder = jest.spyOn(UsersService.prototype, 'findAuthByNationalId');
      const res = await login(u.nationalId, PASSWORD, ip).expect(429);
      expect(res.body.code).toBe('LOGIN_LOCKED');
      expect(res.body.details.retryAfterSeconds).toBeGreaterThan(0);
      expect(Number(res.headers['retry-after'])).toBe(res.body.details.retryAfterSeconds);
      expect(Number(res.headers['retry-after'])).toBeLessThanOrEqual(900);
      expect(verifySpy).not.toHaveBeenCalled();
      expect(finder).not.toHaveBeenCalled();
      expect(await redis.smembers(`user_sessions:${u.id}`)).toEqual([]);
      // a different IP is not locked by the ip+nid counter
      await login(u.nationalId, PASSWORD, nextIp()).expect(200);
    });

    it('the 10th failure is still a plain 401; the lock is audited ONCE with meta {scope} only and no ip/nid', async () => {
      const u = await mkUser();
      const ip = nextIp();
      const before = await countAudit('auth.login_locked');
      for (let i = 0; i < 10; i++) await login(u.nationalId, WRONG, ip).expect(401);
      for (let i = 0; i < 3; i++) await login(u.nationalId, WRONG, ip).expect(429);
      const rows = await conn.model<AuditLog>(AuditLog.name).find({ action: 'auth.login_locked' }).sort({ _id: -1 }).limit(5).lean();
      expect(await countAudit('auth.login_locked')).toBe(before + 1);
      expect(rows[0]).toMatchObject({ actorId: null, actorRole: null, meta: { scope: 'ip_nid' } });
      expect(Object.keys(rows[0].meta!)).toEqual(['scope']);
      expect(rows[0].ip).toBeUndefined();
      expect(JSON.stringify(rows[0])).not.toContain(u.nationalId);
    });

    it('locked response for an UNKNOWN identity is the same as for a real one', async () => {
      const u = await mkUser();
      const ghost = nid(900002);
      const ipA = nextIp();
      const ipB = nextIp();
      for (let i = 0; i < 10; i++) {
        await login(u.nationalId, WRONG, ipA).expect(401);
        await login(ghost, WRONG, ipB).expect(401);
      }
      const a = await login(u.nationalId, WRONG, ipA).expect(429);
      const b = await login(ghost, WRONG, ipB).expect(429);
      expect(a.body.code).toBe(b.body.code);
      expect(a.body.message).toBe(b.body.message);
      expect(Object.keys(a.headers).sort()).toEqual(Object.keys(b.headers).sort());
    });

    it('per-national-ID counter (20 failures / 1 h) spans IPs: two locked IPs, then a THIRD IP is refused with the correct password', async () => {
      const u = await mkUser();
      for (const ip of [nextIp(), nextIp()]) for (let i = 0; i < 10; i++) await login(u.nationalId, WRONG, ip).expect(401);
      const res = await login(u.nationalId, PASSWORD, nextIp()).expect(429);
      expect(res.body.code).toBe('LOGIN_LOCKED');
      expect(Number(res.headers['retry-after'])).toBeLessThanOrEqual(3600);
      expect(Number(res.headers['retry-after'])).toBeGreaterThan(900);
      expect(await redis.get(`rl:login:nid:${u.nationalId}`)).toBe('20');
    });

    it('a successful login does NOT reset the counters: 5 fails + success + 5 fails = locked', async () => {
      const u = await mkUser();
      const ip = nextIp();
      for (let i = 0; i < 5; i++) await login(u.nationalId, WRONG, ip).expect(401);
      await login(u.nationalId, PASSWORD, ip).expect(200);
      expect(await redis.get(ipKey(ip, u.nationalId))).toBe('5');
      for (let i = 0; i < 5; i++) await login(u.nationalId, WRONG, ip).expect(401);
      await login(u.nationalId, PASSWORD, ip).expect(429);
    });

    it('successful logins are never counted', async () => {
      const u = await mkUser();
      const ip = nextIp();
      for (let i = 0; i < 12; i++) await login(u.nationalId, PASSWORD, ip).expect(200);
      // every success reserves and then refunds: the counters are back to 0
      expect(Number((await redis.get(ipKey(ip, u.nationalId))) ?? 0)).toBe(0);
      expect(Number((await redis.get(`rl:login:nid:${u.nationalId}`)) ?? 0)).toBe(0);
    });

    it('the lock ends when the window expires', async () => {
      const u = await mkUser();
      const ip = nextIp();
      for (let i = 0; i < 10; i++) await login(u.nationalId, WRONG, ip).expect(401);
      await login(u.nationalId, PASSWORD, ip).expect(429);
      await redis.expire(ipKey(ip, u.nationalId), 1); // simulate the 15 minutes passing
      await new Promise((r) => setTimeout(r, 1300));
      await login(u.nationalId, PASSWORD, ip).expect(200);
    });

    it('Persian-digit spelling of the same ID shares the counter', async () => {
      const u = await mkUser();
      const fa = u.nationalId.replace(/[0-9]/g, (d) => '۰۱۲۳۴۵۶۷۸۹'[Number(d)]);
      const ip = nextIp();
      for (let i = 0; i < 5; i++) await login(u.nationalId, WRONG, ip).expect(401);
      for (let i = 0; i < 5; i++) await login(fa, WRONG, ip).expect(401);
      await login(u.nationalId, PASSWORD, ip).expect(429);
    });

    it('malformed national IDs count against the IP only (bounded keys) and cannot poison a real ID', async () => {
      const ip = nextIp();
      const before = (await scanKeys(redis, 'rl:login:*')).length;
      for (let i = 0; i < 10; i++) await login(`garbage-${i}`, WRONG, ip).expect(401);
      await login('another-garbage', WRONG, ip).expect(429);
      expect((await scanKeys(redis, 'rl:login:*')).length).toBe(before + 1); // one 'invalid' key, not one per string
      const u = await mkUser();
      await login(u.nationalId, PASSWORD, ip).expect(200); // same IP, real ID: unaffected
    });

    it('the limiter sees the NORMALISED req.ip derived from x-forwarded-for (trust proxy 1)', async () => {
      const u = await mkUser();
      const reserve = jest.spyOn(RateLimiter.prototype, 'reserve');
      await login(u.nationalId, WRONG, '198.51.100.23').expect(401);
      await login(u.nationalId, WRONG, '::ffff:198.51.100.24').expect(401);
      expect(reserve.mock.calls.map((c) => c[0].map((e) => e.key))).toEqual([
        [`login:198.51.100.23:${u.nationalId}`, `login:nid:${u.nationalId}`],
        [`login:198.51.100.24:${u.nationalId}`, `login:nid:${u.nationalId}`],
      ]);
    });

    it('ATOMIC: 50 parallel wrong attempts for one ip+nid run EXACTLY 10 argon2 verifications; the other 40 are 429', async () => {
      const u = await mkUser();
      const ip = nextIp();
      const verify = jest.spyOn(PasswordService.prototype, 'verify');
      const res = await Promise.all(Array.from({ length: 50 }, () => login(u.nationalId, WRONG, ip)));
      expect(verify).toHaveBeenCalledTimes(10);
      expect(res.filter((r) => r.status === 401)).toHaveLength(10);
      expect(res.filter((r) => r.status === 429)).toHaveLength(40);
      expect(res.every((r) => r.status === 401 || r.status === 429)).toBe(true);
      expect(await redis.get(ipKey(ip, u.nationalId))).toBe('10');
    });

    it('ATOMIC: the same national ID from 25 different IPs in parallel runs exactly 20 verifications in total', async () => {
      const u = await mkUser();
      const verify = jest.spyOn(PasswordService.prototype, 'verify');
      const res = await Promise.all(Array.from({ length: 25 }, () => login(u.nationalId, WRONG, nextIp())));
      expect(verify).toHaveBeenCalledTimes(20);
      expect(res.filter((r) => r.status === 401)).toHaveLength(20);
      expect(res.filter((r) => r.status === 429)).toHaveLength(5);
    });

    it('ATOMIC: the malformed-ID bucket is reserved atomically too (exactly 10 dummy verifications out of 30)', async () => {
      const ip = nextIp();
      const dummy = jest.spyOn(PasswordService.prototype, 'verifyAgainstDummy');
      const res = await Promise.all(Array.from({ length: 30 }, (_, i) => login(`junk-${i}`, WRONG, ip)));
      expect(dummy).toHaveBeenCalledTimes(10);
      expect(res.filter((r) => r.status === 429)).toHaveLength(20);
    });

    it('a parallel burst containing ONE correct password after 9 failures stays bounded: at most 10 verifications, at most one 200, never a lock bypass', async () => {
      const u = await mkUser();
      const ip = nextIp();
      for (let i = 0; i < 9; i++) await login(u.nationalId, WRONG, ip).expect(401);
      const verify = jest.spyOn(PasswordService.prototype, 'verify');
      // Either the correct password takes the 10th reservation (allowed, then refunded) or it is refused as locked;
      // a refund may let later arrivals through, so the invariant is only the bound on concurrent verifications.
      const res = await Promise.all([login(u.nationalId, PASSWORD, ip), ...Array.from({ length: 9 }, () => login(u.nationalId, WRONG, ip))]);
      expect(verify.mock.calls.length).toBeLessThanOrEqual(2);
      expect(res.filter((r) => r.status === 200).length).toBeLessThanOrEqual(1);
      expect(res.filter((r) => r.status === 401).length).toBeLessThanOrEqual(1);
      expect(res.every((r) => [200, 401, 429].includes(r.status))).toBe(true);
      expect(Number(await redis.get(ipKey(ip, u.nationalId)))).toBeLessThanOrEqual(10);
    });

    it('a successful login gives its reservation back: 3 failures + success leaves the counters at 3', async () => {
      const u = await mkUser();
      const ip = nextIp();
      for (let i = 0; i < 3; i++) await login(u.nationalId, WRONG, ip).expect(401);
      await login(u.nationalId, PASSWORD, ip).expect(200);
      expect(await redis.get(ipKey(ip, u.nationalId))).toBe('3');
      expect(await redis.get(`rl:login:nid:${u.nationalId}`)).toBe('3');
    });

    it('a correct password on a suspended account also gives the reservation back', async () => {
      const u = await mkUser('suspended');
      const ip = nextIp();
      await login(u.nationalId, PASSWORD, ip).expect(403);
      expect(await redis.get(ipKey(ip, u.nationalId))).toBe('0');
    });

    it('the lock audit fires once, for the failure whose reservation reached the limit', async () => {
      const u = await mkUser();
      const ip = nextIp();
      const before = await countAudit('auth.login_locked');
      for (let i = 0; i < 9; i++) await login(u.nationalId, WRONG, ip).expect(401);
      expect(await countAudit('auth.login_locked')).toBe(before);
      await login(u.nationalId, WRONG, ip).expect(401); // the 10th reservation reaches the limit and fails
      expect(await countAudit('auth.login_locked')).toBe(before + 1);
      await login(u.nationalId, WRONG, ip).expect(429);
      expect(await countAudit('auth.login_locked')).toBe(before + 1);
    });
  });

  describe('account status gating (only AFTER a correct password)', () => {
    it.each([
      ['suspended', 'ACCOUNT_SUSPENDED'],
      ['blocked', 'ACCOUNT_BLOCKED'],
      ['unverified', 'ACCOUNT_UNVERIFIED'],
    ] as const)('%s: correct password is 403 %s with no session; wrong password stays the generic 401', async (status, code) => {
      const u = await mkUser(status);
      const wrong = await login(u.nationalId, WRONG).expect(401);
      expect(wrong.body.code).toBe('AUTH_INVALID_CREDENTIALS');
      const res = await login(u.nationalId, PASSWORD).expect(403);
      expect(res.body.code).toBe(code);
      expect(JSON.stringify(res.body)).not.toMatch(/eyJ/);
      expect(res.headers['set-cookie']).toBeUndefined();
      expect(await redis.smembers(`user_sessions:${u.id}`)).toEqual([]);
      const audited = await auditRows({ action: 'auth.login_blocked_account', actorId: u.id });
      expect(audited).toHaveLength(1);
      if (audited[0]) expect(audited[0].meta).toEqual({ method: 'password', status });
    });

    it('the status check cannot run before the password check: a suspended user with a WRONG password gets the same response as an unknown one', async () => {
      const u = await mkUser('suspended');
      const unknown = await login(nid(900003), WRONG).expect(401);
      const suspended = await login(u.nationalId, WRONG).expect(401);
      expect(suspended.body).toEqual(unknown.body);
      expect(await auditRows({ action: 'auth.login_blocked_account', actorId: u.id })).toHaveLength(0);
    });

    it.each(['pending_review', 'approved', 'rejected'] as const)('%s may log in and sees its status', async (status) => {
      const u = await mkUser(status);
      const res = await login(u.nationalId, PASSWORD).expect(200);
      expect(res.body.user.status).toBe(status);
    });
  });

  describe('OTP request', () => {
    it('answers 202 {120,60} identically for approved, unknown, unverified, suspended and blocked mobiles; SMS only for the eligible one', async () => {
      const approved = await mkUser('approved');
      const unknownMobile = '09129999001';
      const mobiles = [approved.mobile, unknownMobile, (await mkUser('unverified')).mobile, (await mkUser('suspended')).mobile, (await mkUser('blocked')).mobile];
      const out: ReturnType<typeof observable>[] = [];
      const sentBefore = sent.length;
      for (const m of mobiles) out.push(observable(await otpRequest(m).expect(202)));
      for (const o of out) expect(o).toEqual(out[0]);
      expect(out[0].body).toEqual({ expiresInSeconds: 120, resendAfterSeconds: 60 });
      expect(sent.length - sentBefore).toBe(1);
      expect(sent.at(-1)).toMatchObject({ mobile: approved.mobile, purpose: 'login' });
      expect(sent.at(-1)!.code).toMatch(/^\d{6}$/);
    });

    it('cooldown, daily limit and IP limit are identical for known and unknown mobiles', async () => {
      const known = await mkUser('approved');
      const unknown = '09129999002';
      const results: Record<string, unknown[]> = { known: [], unknown: [] };
      for (const [name, m] of [['known', known.mobile], ['unknown', unknown]] as const) {
        const ip = nextIp();
        await otpRequest(m, ip).expect(202);
        const tooSoon = await otpRequest(m, ip).expect(429);
        results[name].push({ code: tooSoon.body.code, status: tooSoon.status, retry: tooSoon.headers['retry-after'] !== undefined });
        for (let i = 0; i < 4; i++) {
          await clearCooldown(m);
          await otpRequest(m, nextIp()).expect(202);
        }
        await clearCooldown(m);
        const daily = await otpRequest(m, nextIp()).expect(429);
        results[name].push({ code: daily.body.code, status: daily.status, retry: daily.headers['retry-after'] !== undefined });
      }
      expect(results.known).toEqual(results.unknown);
      expect(results.known).toEqual([
        { code: 'OTP_TOO_SOON', status: 429, retry: true },
        { code: 'OTP_DAILY_LIMIT', status: 429, retry: true },
      ]);
    });

    it('21st request from one IP in an hour is OTP_IP_LIMIT, for any mobile; the limiter bucket is the normalised x-forwarded-for', async () => {
      const hit = jest.spyOn(RateLimiter.prototype, 'hit');
      const ip = '192.0.2.201';
      for (let i = 0; i < 20; i++) await otpRequest(`0912888${String(1000 + i)}`, ip).expect(202);
      const res = await otpRequest('09128880000', ip).expect(429);
      expect(res.body.code).toBe('OTP_IP_LIMIT');
      expect(hit.mock.calls.some((c) => c[0] === 'otp:ip:192.0.2.201')).toBe(true);
    });

    it('rejects a malformed mobile and every purpose except login (400, not account dependent)', async () => {
      await otpRequest('0912', nextIp()).expect(400);
      await otpRequest(12345678901, nextIp()).expect(400);
      for (const p of ['registration', 'LOGIN', '', null, 1]) {
        const res = await otpRequest('09129999003', nextIp(), p).expect(400);
        expect(res.body.code).toBe('VALIDATION_FAILED');
      }
    });

    it('Persian-digit mobile is the same mobile (cooldown shared)', async () => {
      const u = await mkUser('approved');
      const fa = u.mobile.replace(/[0-9]/g, (d) => '۰۱۲۳۴۵۶۷۸۹'[Number(d)]);
      await otpRequest(fa).expect(202);
      expect((await otpRequest(u.mobile).expect(429)).body.code).toBe('OTP_TOO_SOON');
    });
  });

  describe('OTP verify', () => {
    it('correct code logs in once: same response shape as password login, audited with method otp; reuse is refused', async () => {
      const u = await mkUser('approved');
      await otpRequest(u.mobile).expect(202);
      const code = lastCode(u.mobile);
      const res = await otpVerify(u.mobile, code).expect(200);
      expect(Object.keys(res.body).sort()).toEqual(['accessToken', 'expiresIn', 'refreshToken', 'user']);
      expect(res.body.user).toEqual({ id: u.id, role: 'student', status: 'approved', firstName: 'Ali', lastName: 'Rezaei' });
      await request(server()).get('/api/auth/me').set('Authorization', `Bearer ${res.body.accessToken}`).expect(200);
      const rows = await auditRows({ action: 'auth.login', actorId: u.id });
      expect(rows.at(-1)!.meta).toEqual({ method: 'otp' });
      const replay = await otpVerify(u.mobile, code).expect(401);
      expect(replay.body.code).toBe('AUTH_INVALID_OTP');
    });

    it('web client gets cookies and no tokens in the body', async () => {
      const u = await mkUser('approved');
      await otpRequest(u.mobile).expect(202);
      const res = await request(server())
        .post('/api/auth/otp/verify')
        .set('x-forwarded-for', nextIp())
        .set('x-sakko-client', 'web')
        .set('x-requested-with', 'sakko-web')
        .send({ mobile: u.mobile, purpose: 'login', code: lastCode(u.mobile) })
        .expect(200);
      expect(res.body.accessToken).toBeUndefined();
      expect((res.headers['set-cookie'] as unknown as string[]).some((c) => c.startsWith('sakko_rt='))).toBe(true);
    });

    it('unknown mobile, wrong code, ineligible mobile and malformed code are byte-identical 401 AUTH_INVALID_OTP', async () => {
      const known = await mkUser('approved');
      const suspended = await mkUser('suspended');
      await otpRequest(known.mobile).expect(202);
      await otpRequest('09129999010').expect(202); // unknown mobile with a stored code nobody knows
      await otpRequest(suspended.mobile).expect(202);
      const wrong = lastCode(known.mobile) === '000000' ? '000001' : '000000';
      const results = [
        observable(await otpVerify(known.mobile, wrong).expect(401)),
        observable(await otpVerify('09129999010', wrong).expect(401)),
        observable(await otpVerify('09129999011', wrong).expect(401)), // never requested at all
        observable(await otpVerify(suspended.mobile, wrong).expect(401)),
        observable(await otpVerify(known.mobile, 'abc').expect(401)),
        observable(await otpVerify(known.mobile, '').expect(401)),
      ];
      for (const r of results) expect(r).toEqual(results[0]);
      expect((results[0].body as { code: string }).code).toBe('AUTH_INVALID_OTP');
    });

    it('5 wrong attempts lock the code: even the correct one is then 429 OTP_LOCKED', async () => {
      const u = await mkUser('approved');
      await otpRequest(u.mobile).expect(202);
      const code = lastCode(u.mobile);
      const wrong = code === '000000' ? '000001' : '000000';
      for (let i = 0; i < 5; i++) await otpVerify(u.mobile, wrong).expect(401);
      const res = await otpVerify(u.mobile, code).expect(429);
      expect(res.body.code).toBe('OTP_LOCKED');
      expect(res.headers['retry-after']).toBeDefined();
    });

    it('the lock applies to an unknown mobile in exactly the same way (no enumeration through lockout)', async () => {
      const m = '09129999020';
      await otpRequest(m).expect(202);
      for (let i = 0; i < 5; i++) await otpVerify(m, '123456').expect(401);
      const res = await otpVerify(m, '123456').expect(429);
      expect(res.body.code).toBe('OTP_LOCKED');
    });

    it('a REGISTRATION code cannot log anyone in', async () => {
      const u = await mkUser('approved');
      const reg: string[] = [];
      const svc = new OtpService(redis, app.get(RateLimiter), env(), { send: async (_m, c) => void reg.push(c) });
      await svc.request(u.mobile, 'registration', { ip: nextIp() });
      expect(reg).toHaveLength(1);
      const res = await otpVerify(u.mobile, reg[0]).expect(401);
      expect(res.body.code).toBe('AUTH_INVALID_OTP');
      // and the public route cannot even be asked to issue one
      await otpRequest(u.mobile, nextIp(), 'registration').expect(400);
      await otpVerify(u.mobile, reg[0], nextIp(), 'registration').expect(400);
    });

    it('verify is limited to 60 per IP per hour: the 61st is 429 OTP_IP_LIMIT even with a valid code', async () => {
      const u = await mkUser('approved');
      await otpRequest(u.mobile).expect(202);
      const ip = '192.0.2.202';
      const hit = jest.spyOn(RateLimiter.prototype, 'hit');
      for (let i = 0; i < 60; i++) await otpVerify(`0912777${String(1000 + i)}`, '123456', ip).expect(401);
      const res = await otpVerify(u.mobile, lastCode(u.mobile), ip).expect(429);
      expect(res.body.code).toBe('OTP_IP_LIMIT');
      expect(hit.mock.calls.some((c) => c[0] === 'otp:vip:192.0.2.202')).toBe(true);
      await otpVerify(u.mobile, lastCode(u.mobile), nextIp()).expect(200); // the code was not burnt by the refused attempt
    });

    it.each([
      ['suspended', 'ACCOUNT_SUSPENDED'],
      ['blocked', 'ACCOUNT_BLOCKED'],
    ] as const)('an account %s after the code was sent is refused with 403 %s (no session)', async (status, code) => {
      const u = await mkUser('approved');
      await otpRequest(u.mobile).expect(202);
      await conn.db!.collection('users').updateOne({ _id: new Types.ObjectId(u.id) }, { $set: { status } });
      const res = await otpVerify(u.mobile, lastCode(u.mobile)).expect(403);
      expect(res.body.code).toBe(code);
      expect(await redis.smembers(`user_sessions:${u.id}`)).toEqual([]);
      expect(await auditRows({ action: 'auth.login_blocked_account', actorId: u.id })).toHaveLength(1);
    });

    it('pending_review and rejected users may log in with OTP', async () => {
      for (const status of ['pending_review', 'rejected'] as const) {
        const u = await mkUser(status);
        await otpRequest(u.mobile).expect(202);
        const res = await otpVerify(u.mobile, lastCode(u.mobile)).expect(200);
        expect(res.body.user.status).toBe(status);
      }
    });

    it('the OtpService instance the HTTP layer uses is the exported one (wiring for later tasks)', () => {
      expect(otp).toBeInstanceOf(OtpService);
    });
  });

  describe('web CSRF on public unsafe routes', () => {
    const WEBH = { 'x-sakko-client': 'web' };
    it('login, otp/request and otp/verify need x-requested-with: sakko-web in web mode, and bearer clients are unaffected', async () => {
      const u = await mkUser();
      for (const [path, body] of [
        ['/api/auth/login', { nationalId: u.nationalId, password: PASSWORD }],
        ['/api/auth/otp/request', { mobile: u.mobile, purpose: 'login' }],
        ['/api/auth/otp/verify', { mobile: u.mobile, purpose: 'login', code: '123456' }],
      ] as const) {
        const res = await request(server()).post(path).set('x-forwarded-for', nextIp()).set(WEBH).send(body).expect(403);
        expect(res.body.code).toBe('CSRF_HEADER_REQUIRED');
        expect(res.headers['set-cookie']).toBeUndefined();
        const wrong = await request(server()).post(path).set('x-forwarded-for', nextIp()).set(WEBH).set('x-requested-with', 'XMLHttpRequest').send(body).expect(403);
        expect(wrong.body.code).toBe('CSRF_HEADER_REQUIRED');
      }
      expect(await redis.exists(`rl:login:nid:${u.nationalId}`)).toBe(0); // refused before any limiter work
      await request(server()).post('/api/auth/otp/request').set('x-forwarded-for', nextIp()).set(WEBH).set('x-requested-with', 'sakko-web').send({ mobile: u.mobile, purpose: 'login' }).expect(202);
      await login(u.nationalId, PASSWORD).expect(200); // non-web client, no header needed
    });
  });

  describe('OTP delivery failures and audit ip', () => {
    afterEach(() => {
      sendImpl = async (mobile, code, purpose) => void sent.push({ mobile, code, purpose });
    });

    it('a throwing sender for an eligible user gives the identical 202, keeps the cooldown and record, logs the class only', async () => {
      const known = await mkUser('approved');
      const unknown = '09129999040';
      sendImpl = async () => {
        throw Object.assign(new Error('provider secret-token-xyz'), { name: 'ProviderDown' });
      };
      const a = await otpRequest(known.mobile).expect(202);
      const b = await otpRequest(unknown).expect(202);
      expect(observable(a)).toEqual(observable(b));
      expect(await redis.exists(`otp:rec:login:${known.mobile}`)).toBe(1);
      expect(await redis.pttl(`otp:cd:login:${known.mobile}`)).toBeGreaterThan(0);
      expect((await otpRequest(known.mobile).expect(429)).body.code).toBe('OTP_TOO_SOON'); // same as the unknown one
      expect((await otpRequest(unknown).expect(429)).body.code).toBe('OTP_TOO_SOON');
      expect(logged()).toContain('otp delivery failed: Error');
      expect(logged()).not.toContain('secret-token-xyz');
    });

    it('a slow sender is awaited only for its own duration (Task 16 will queue the send)', async () => {
      const u = await mkUser('approved');
      sendImpl = async (mobile, code, purpose) => {
        await new Promise((r) => setTimeout(r, 200));
        sent.push({ mobile, code, purpose });
      };
      const t0 = Date.now();
      await otpRequest(u.mobile).expect(202);
      const took = Date.now() - t0;
      expect(took).toBeGreaterThanOrEqual(190);
      expect(took).toBeLessThan(2500);
    });

    it('audit rows store the bucketed ip, like sessions (v4-mapped collapsed, IPv6 to its /64)', async () => {
      const a = await mkUser();
      await login(a.nationalId, PASSWORD, '::ffff:203.0.113.7').expect(200);
      expect((await auditRows({ action: 'auth.login', actorId: a.id }))[0].ip).toBe('203.0.113.7');
      const b = await mkUser();
      await login(b.nationalId, PASSWORD, '2001:db8:1:2:aaaa:bbbb:cccc:dddd').expect(200);
      expect((await auditRows({ action: 'auth.login', actorId: b.id }))[0].ip).toBe('v6:2001:db8:1:2');
      const c = await mkUser('suspended');
      await login(c.nationalId, PASSWORD, '::ffff:203.0.113.8').expect(403);
      expect((await auditRows({ action: 'auth.login_blocked_account', actorId: c.id }))[0].ip).toBe('203.0.113.8');
    });
  });

  describe('sessions', () => {
    it('the 11th login evicts the oldest: at most 10 live sessions, and the oldest token stops working', async () => {
      const u = await mkUser();
      const tokens: string[] = [];
      for (let i = 0; i < 11; i++) {
        const res = await login(u.nationalId, PASSWORD).expect(200);
        tokens.push(res.body.accessToken);
        await new Promise((r) => setTimeout(r, 3)); // distinct createdAt
      }
      expect(await redis.scard(`user_sessions:${u.id}`)).toBe(10);
      await request(server()).get('/api/auth/me').set('Authorization', `Bearer ${tokens[0]}`).expect(401);
      await request(server()).get('/api/auth/me').set('Authorization', `Bearer ${tokens[10]}`).expect(200);
    });

    it('a session records its creation time for the 90 day absolute limit', async () => {
      const u = await mkUser();
      await login(u.nationalId, PASSWORD).expect(200);
      const [sid] = await redis.smembers(`user_sessions:${u.id}`);
      expect(Math.abs(Number(await redis.hget(`sess:${sid}`, 'createdAt')) - Date.now())).toBeLessThan(10_000);
    });
  });

  describe('refresh rate limit', () => {
    it('30 refreshes per minute per IP: the 31st is 429 RATE_LIMITED + Retry-After, decided BEFORE token verification; other IPs unaffected', async () => {
      const ip = '192.0.2.203';
      const post = (ipAddr: string) => request(server()).post('/api/auth/refresh').set('x-forwarded-for', ipAddr).send({ refreshToken: 'garbage' });
      for (let i = 0; i < 30; i++) expect((await post(ip).expect(401)).body.code).toBe('UNAUTHORIZED');
      const res = await post(ip).expect(429);
      expect(res.body.code).toBe('RATE_LIMITED');
      expect(Number(res.headers['retry-after'])).toBeGreaterThan(0);
      expect(Number(res.headers['retry-after'])).toBeLessThanOrEqual(60);
      await post('192.0.2.204').expect(401);
    });

    it('::ffff: and plain spellings of one IPv4 share the refresh bucket', async () => {
      const post = (ipAddr: string) => request(server()).post('/api/auth/refresh').set('x-forwarded-for', ipAddr).send({});
      for (let i = 0; i < 15; i++) await post('192.0.2.205').expect(401);
      for (let i = 0; i < 15; i++) await post('::ffff:192.0.2.205').expect(401);
      await post('192.0.2.205').expect(429);
    });
  });

  describe('fail closed', () => {
    const outage = (name: string) => Object.assign(new Error('boom redis://u:secret@127.0.0.1:1 mongodb://u:secret@h'), { name });

    it('Redis failing: login, otp/request, otp/verify and refresh are 503 SERVICE_UNAVAILABLE (never an allowed attempt), without leaking details', async () => {
      const u = await mkUser();
      const evalSpy = jest.spyOn(redis, 'eval').mockRejectedValue(outage('Error'));
      jest.spyOn(redis, 'get').mockRejectedValue(outage('Error'));
      const post = (path: string, body: unknown) => request(server()).post(path).set('x-forwarded-for', nextIp()).send(body as object);
      const verifySpy = jest.spyOn(PasswordService.prototype, 'verify');
      for (const [path, body] of [
        ['/api/auth/login', { nationalId: u.nationalId, password: PASSWORD }],
        ['/api/auth/otp/request', { mobile: u.mobile, purpose: 'login' }],
        ['/api/auth/otp/verify', { mobile: u.mobile, purpose: 'login', code: '123456' }],
        ['/api/auth/refresh', { refreshToken: 'x' }],
      ] as const) {
        const res = await post(path, body).expect(503);
        expect(res.body.code).toBe('SERVICE_UNAVAILABLE');
        expect(JSON.stringify(res.body)).not.toMatch(/redis|127\.0\.0\.1|secret/i);
      }
      expect(verifySpy).not.toHaveBeenCalled(); // the lockout check failed closed before any credential work
      expect(evalSpy).toHaveBeenCalled();
      expect(logged()).not.toContain('secret');
      expect(logged()).toContain('redis unavailable: Error');
    });

    it('a Lua/script error is logged as "redis script error" (class name only) and is still 503', async () => {
      const u = await mkUser();
      jest.spyOn(redis, 'eval').mockRejectedValue(outage('ReplyError'));
      const res = await login(u.nationalId, PASSWORD).expect(503);
      expect(res.body.code).toBe('SERVICE_UNAVAILABLE');
      expect(logged()).toContain('redis script error: ReplyError');
      expect(logged()).not.toContain('secret');
    });

    it('Mongo failing: login (user lookup) and otp/request are 503, and no argon2 work or SMS happens', async () => {
      const userModel = app.get<{ findOne: (...a: unknown[]) => unknown }>(getModelToken('User'));
      const failing = () => ({ select() { return this; }, lean: () => Promise.reject(outage('MongoNetworkError')) });
      jest.spyOn(userModel, 'findOne').mockImplementation(failing as never);
      const verifySpy = jest.spyOn(PasswordService.prototype, 'verify');
      const sentBefore = sent.length;
      const l = await login(nid(1), PASSWORD).expect(503);
      expect(l.body.code).toBe('SERVICE_UNAVAILABLE');
      const o = await otpRequest('09129999030').expect(503);
      expect(o.body.code).toBe('SERVICE_UNAVAILABLE');
      expect(verifySpy).not.toHaveBeenCalled();
      expect(sent.length).toBe(sentBefore);
      expect(JSON.stringify([l.body, o.body])).not.toMatch(/mongo|secret/i);
    });
  });

  describe('no leaks', () => {
    it('no password, national ID, OTP code or token reaches any log line or audit row produced by this suite', async () => {
      const u = await mkUser('approved');
      await login(u.nationalId, WRONG).expect(401);
      const ok = await login(u.nationalId, PASSWORD).expect(200);
      await otpRequest(u.mobile).expect(202);
      const code = lastCode(u.mobile);
      await otpVerify(u.mobile, code).expect(200);
      const text = logged();
      for (const secret of [PASSWORD, WRONG, u.nationalId, code, ok.body.accessToken, ok.body.refreshToken, HASH]) {
        expect(text).not.toContain(secret);
      }
      const rows = JSON.stringify(await conn.model<AuditLog>(AuditLog.name).find({}).lean());
      for (const secret of [PASSWORD, WRONG, ok.body.accessToken, ok.body.refreshToken, HASH]) expect(rows).not.toContain(secret);
      expect(rows).not.toContain(u.nationalId);
      expect(rows).not.toContain(code);
      // responses of failures never echo input
      const bad = await login(u.nationalId, WRONG).expect(401);
      expect(JSON.stringify(bad.body) + JSON.stringify(bad.headers)).not.toContain(u.nationalId);
    });
  });
});
