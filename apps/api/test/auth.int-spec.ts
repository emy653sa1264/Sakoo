import { Controller, Delete, Get, Global, Module, Param, Patch, Post, Put, Req, Res, type INestApplication } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { getConnectionToken } from '@nestjs/mongoose';
import { Test } from '@nestjs/testing';
import type { Request, Response } from 'express';
import type Redis from 'ioredis';
import type { Connection } from 'mongoose';
import request from 'supertest';
import { AppError } from '../src/common/errors';
import { AuditModule } from '../src/audit/audit.module';
import { AuditLog } from '../src/audit/audit-log.schema';
import { AuthTransport } from '../src/auth/auth-transport';
import { AuthModule } from '../src/auth/auth.module';
import { Public } from '../src/auth/decorators/public.decorator';
import { RequireApproved } from '../src/auth/decorators/require-approved.decorator';
import { Roles } from '../src/auth/decorators/roles.decorator';
import { SessionStore } from '../src/auth/session.store';
import { TokenService } from '../src/auth/token.service';
import { ConfigModule, ENV } from '../src/config/config.module';
import { loadEnv, type Env } from '../src/config/env';
import { configureApp } from '../src/configure-app';
import { RedisModule } from '../src/redis/redis.module';
import { REDIS } from '../src/redis/redis.token';
import type { Role } from '../src/users/account-status';
import { UsersService } from '../src/users/users.service';
import { connectTestMongo, dropTestDb } from './helpers/mongo';
import { TEST_DBS, cleanTestKeys, connectTestRedis, dropTestRedis, testRedisUrl } from './helpers/redis';
import { loadTestEnv } from './helpers/env';

loadTestEnv();
process.env.REDIS_URL = testRedisUrl(TEST_DBS.auth);

@Controller('probe')
class ProbeController {
  constructor(
    private readonly transport: AuthTransport,
    private readonly users: UsersService,
  ) {}
  @Public() @Get('public') pub() { return { ok: true }; }
  @Get('open') open() { return { ok: true }; }
  @Post('write') write() { return { ok: true }; }
  @Put('write') put() { return { ok: true }; }
  @Patch('write') patch() { return { ok: true }; }
  @Delete('write') del() { return { ok: true }; }
  @Roles('super_admin') @Get('admin') admin() { return { ok: true }; }
  @RequireApproved() @Get('approved') approved() { return { ok: true }; }
  @Public() @Roles('super_admin') @Get('public-admin') publicAdmin() { return { ok: true }; }
  @Public()
  @Post('issue/:id')
  async issue(@Param('id') id: string, @Req() req: Request, @Res({ passthrough: true }) res: Response) {
    const u = (await this.users.findById(id))!;
    return this.transport.issueSession(res, req, u);
  }
  @Public()
  @Post('clear')
  clear(@Res({ passthrough: true }) res: Response) {
    this.transport.clearSession(res);
    return { ok: true };
  }
}

const sys = { id: null, role: null };
const admin = { id: 'admin1', role: 'super_admin' as const };
let seq = 0;

describe('Auth core (real Mongo + Redis, full HTTP stack)', () => {
  let conn: Connection;
  let app: INestApplication;
  let prodApp: INestApplication;
  let users: UsersService;
  let sessions: SessionStore;
  let tokens: TokenService;
  let redis: Redis;
  let adminRedis: Redis;
  const raw = new JwtService();
  const env = (): Env => loadEnv(process.env);

  async function boot(nodeEnv: 'test' | 'production'): Promise<INestApplication> {
    @Global()
    @Module({ providers: [{ provide: getConnectionToken(), useValue: conn }], exports: [getConnectionToken()] })
    class TestMongoModule {}
    @Module({ imports: [AuthModule], controllers: [ProbeController] })
    class ProbeModule {}
    const mod = await Test.createTestingModule({
      imports: [ConfigModule, RedisModule, TestMongoModule, AuditModule, AuthModule, ProbeModule],
    })
      .overrideProvider(ENV)
      .useValue({ ...env(), NODE_ENV: nodeEnv })
      .compile();
    const a = mod.createNestApplication({ logger: false });
    configureApp(a, { ...env(), NODE_ENV: nodeEnv });
    await a.init();
    return a;
  }

  beforeAll(async () => {
    adminRedis = await connectTestRedis(TEST_DBS.auth); // claims the db (sentinel) before the apps write to it
    conn = await connectTestMongo('auth');
    app = await boot('test');
    prodApp = await boot('production');
    users = app.get(UsersService);
    sessions = app.get(SessionStore);
    tokens = app.get(TokenService);
    redis = app.get<Redis>(REDIS);
    for (const r of [redis, prodApp.get<Redis>(REDIS)]) if (r.status !== 'ready') await new Promise<void>((ok) => r.once('ready', () => ok()));
    expect(redis.options.db).toBe(TEST_DBS.auth);
  });
  // /auth/refresh is limited to 30/min per IP and every request here comes from the same address
  beforeEach(async () => cleanTestKeys(adminRedis, ['rl:*']));
  afterAll(async () => {
    try {
      await app?.close();
      await prodApp?.close();
    } finally {
      await dropTestRedis(adminRedis);
      await dropTestDb(conn);
    }
  });

  const server = () => app.getHttpServer();

  async function mkUser(role: Role = 'student', status: 'unverified' | 'approved' = 'approved') {
    seq += 1;
    const u = await users.create({
      nationalId: String(2000000000 + seq),
      mobile: `0913${String(1000000 + seq).padStart(7, '0')}`,
      passwordHash: 'hash-dummy',
      role,
      firstName: 'Ali',
      lastName: 'Rezaei',
    });
    if (status === 'approved') {
      await users.setStatus(u.id, 'pending_review', sys);
      await users.setStatus(u.id, 'approved', admin);
    }
    return u;
  }

  async function mkSession(u: { id: string; role: Role }) {
    const { sid, jti } = await sessions.create(u.id, { ua: 'jest', ip: '127.0.0.1' });
    return { sid, jti, access: tokens.signAccess(u, sid), refresh: tokens.signRefresh(u, sid, jti) };
  }
  const bearer = (t: string) => ({ Authorization: `Bearer ${t}` });
  const WEB = { 'x-sakko-client': 'web' };
  const CSRF = { 'x-requested-with': 'sakko-web' };

  /** Asserts no secret token string appears anywhere in a response body. */
  const noTokensIn = (res: request.Response, ...secrets: string[]) => {
    const text = JSON.stringify(res.body) + (res.text ?? '');
    for (const s of secrets) expect(text).not.toContain(s);
    expect(text).not.toMatch(/eyJ[A-Za-z0-9_-]{5,}\./);
  };

  describe('authentication', () => {
    it('GET /me with a bearer token returns exactly the public profile fields', async () => {
      const u = await mkUser();
      const s = await mkSession(u);
      const res = await request(server()).get('/api/auth/me').set(bearer(s.access)).expect(200);
      expect(res.body).toEqual({ id: u.id, role: 'student', status: 'approved', firstName: 'Ali', lastName: 'Rezaei' });
      const text = JSON.stringify(res.body);
      expect(text).not.toContain(u.nationalId);
      expect(text).not.toContain(u.mobile);
      expect(text).not.toMatch(/hash|password/i);
    });

    it('no token, garbage token, wrong scheme and empty bearer are 401 UNAUTHORIZED without jsonwebtoken text', async () => {
      for (const h of [undefined, 'Bearer garbage', 'Bearer a.b.c', 'Basic abc', 'Bearer', 'Bearer ', 'bearer  x', 'Bearer x y']) {
        const r = request(server()).get('/api/auth/me');
        const res = await (h === undefined ? r : r.set('Authorization', h)).expect(401);
        expect(res.body).toMatchObject({ code: 'UNAUTHORIZED' });
        expect(JSON.stringify(res.body)).not.toMatch(/jwt|malformed|signature|invalid token/i);
      }
    });

    it('an expired access token is 401 TOKEN_EXPIRED', async () => {
      const u = await mkUser();
      const s = await mkSession(u);
      const old = raw.sign(
        { sub: u.id, sid: s.sid, role: 'student', typ: 'access', iat: Math.floor(Date.now() / 1000) - 2000, exp: Math.floor(Date.now() / 1000) - 1000 },
        { secret: env().JWT_ACCESS_SECRET, issuer: 'sakko-api', audience: 'sakko' },
      );
      const res = await request(server()).get('/api/auth/me').set(bearer(old)).expect(401);
      expect(res.body.code).toBe('TOKEN_EXPIRED');
      noTokensIn(res, old);
    });

    it('a refresh token cannot authenticate, and neither can an access-typ token signed with the refresh secret', async () => {
      const u = await mkUser();
      const s = await mkSession(u);
      const res = await request(server()).get('/api/auth/me').set(bearer(s.refresh)).expect(401);
      expect(res.body.code).toBe('UNAUTHORIZED');
      noTokensIn(res, s.refresh);
      const forged = raw.sign({ sub: u.id, sid: s.sid, role: 'student', typ: 'access' }, { secret: env().JWT_REFRESH_SECRET, expiresIn: 60, issuer: 'sakko-api', audience: 'sakko' });
      await request(server()).get('/api/auth/me').set(bearer(forged)).expect(401);
      const registration = raw.sign({ sub: u.id, sid: s.sid, role: 'student', typ: 'registration' }, { secret: env().JWT_ACCESS_SECRET, expiresIn: 60, issuer: 'sakko-api', audience: 'sakko' });
      await request(server()).get('/api/auth/me').set(bearer(registration)).expect(401);
    });

    it('a valid-looking token for a session that does not exist is 401 SESSION_REVOKED', async () => {
      const u = await mkUser();
      const ghost = tokens.signAccess(u, 'G'.repeat(32));
      const res = await request(server()).get('/api/auth/me').set(bearer(ghost)).expect(401);
      expect(res.body.code).toBe('SESSION_REVOKED');
    });

    it('a token for a deleted/unknown user is 401 SESSION_REVOKED', async () => {
      const { sid } = await sessions.create('64b7f0f0f0f0f0f0f0f0f0f0');
      const t = tokens.signAccess({ id: '64b7f0f0f0f0f0f0f0f0f0f0', role: 'student' }, sid);
      const res = await request(server()).get('/api/auth/me').set(bearer(t)).expect(401);
      expect(res.body.code).toBe('SESSION_REVOKED');
    });

    it('an Authorization header always wins over the cookie: a bad bearer plus a valid cookie is 401', async () => {
      const u = await mkUser();
      const s = await mkSession(u);
      await request(server()).get('/api/auth/me').set('Authorization', 'Bearer nope').set('Cookie', `sakko_at=${s.access}`).expect(401);
      await request(server()).get('/api/auth/me').set('Cookie', `sakko_at=${s.access}`).expect(200);
    });

    it('@Public routes need no token; global guards protect everything else by default', async () => {
      await request(server()).get('/api/probe/public').expect(200);
      await request(server()).get('/api/probe/open').expect(401);
      await request(server()).post('/api/probe/write').expect(401);
    });
  });

  describe('immediate effect of revocation and account status', () => {
    it('a suspended user with a still-valid access token gets 401 SESSION_REVOKED on the very next request', async () => {
      const u = await mkUser();
      const s = await mkSession(u);
      await request(server()).get('/api/auth/me').set(bearer(s.access)).expect(200);
      await users.setStatus(u.id, 'suspended', admin, 'test');
      const res = await request(server()).get('/api/auth/me').set(bearer(s.access)).expect(401);
      expect(res.body.code).toBe('SESSION_REVOKED');
      // the same applies to cookie transport
      await request(server()).get('/api/auth/me').set('Cookie', `sakko_at=${s.access}`).expect(401);
      // lifting the suspension restores access: the status is read live, not cached
      await users.setStatus(u.id, 'approved', admin);
      await request(server()).get('/api/auth/me').set(bearer(s.access)).expect(200);
    });

    it('a blocked user is rejected the same way', async () => {
      const u = await mkUser();
      const s = await mkSession(u);
      await users.setStatus(u.id, 'blocked', admin, 'test');
      const res = await request(server()).get('/api/auth/me').set(bearer(s.access)).expect(401);
      expect(res.body.code).toBe('SESSION_REVOKED');
    });

    it('status shown by /me and req.user comes from the database, not the token', async () => {
      const u = await mkUser('student', 'unverified');
      const s = await mkSession(u);
      expect((await request(server()).get('/api/auth/me').set(bearer(s.access)).expect(200)).body.status).toBe('unverified');
      await request(server()).get('/api/probe/approved').set(bearer(s.access)).expect(403);
      await users.setStatus(u.id, 'pending_review', sys);
      await users.setStatus(u.id, 'approved', admin);
      await request(server()).get('/api/probe/approved').set(bearer(s.access)).expect(200);
    });

    it('logout invalidates the access token and the refresh token immediately', async () => {
      const u = await mkUser();
      const s = await mkSession(u);
      await request(server()).post('/api/auth/logout').set(bearer(s.access)).expect(204);
      const res = await request(server()).get('/api/auth/me').set(bearer(s.access)).expect(401);
      expect(res.body.code).toBe('SESSION_REVOKED');
      const r = await request(server()).post('/api/auth/refresh').send({ refreshToken: s.refresh }).expect(401);
      expect(r.body.code).toBe('SESSION_REVOKED');
      expect(await redis.exists(`sess:${s.sid}`)).toBe(0);
      expect(await redis.sismember(`user_sessions:${u.id}`, s.sid)).toBe(0);
    });

    it('logout-all kills every session of the user and none of another user', async () => {
      const u = await mkUser();
      const other = await mkUser();
      const [a, b, c] = [await mkSession(u), await mkSession(u), await mkSession(u)];
      const o = await mkSession(other);
      await request(server()).post('/api/auth/logout-all').set(bearer(a.access)).expect(204);
      for (const s of [a, b, c]) {
        expect((await request(server()).get('/api/auth/me').set(bearer(s.access)).expect(401)).body.code).toBe('SESSION_REVOKED');
        await request(server()).post('/api/auth/refresh').send({ refreshToken: s.refresh }).expect(401);
      }
      await request(server()).get('/api/auth/me').set(bearer(o.access)).expect(200);
    });

    it('logout with an already-dead session is 401 SESSION_REVOKED (documented, not idempotent 204)', async () => {
      const u = await mkUser();
      const s = await mkSession(u);
      await request(server()).post('/api/auth/logout').set(bearer(s.access)).expect(204);
      const again = await request(server()).post('/api/auth/logout').set(bearer(s.access)).expect(401);
      expect(again.body.code).toBe('SESSION_REVOKED');
    });

    it('logout/logout-all/me require authentication', async () => {
      await request(server()).post('/api/auth/logout').expect(401);
      await request(server()).post('/api/auth/logout-all').expect(401);
      await request(server()).get('/api/auth/me').expect(401);
    });
  });

  describe('refresh rotation', () => {
    it('returns a new pair; a token two rotations old is REFRESH_REUSED, the whole family dies and one audit row is written', async () => {
      const u = await mkUser();
      const s = await mkSession(u);
      const ok = await request(server()).post('/api/auth/refresh').send({ refreshToken: s.refresh }).expect(200);
      expect(ok.headers['cache-control']).toBe('no-store');
      expect(ok.body).toMatchObject({ expiresIn: 900, user: { id: u.id, role: 'student', status: 'approved' } });
      expect(ok.body.refreshToken).not.toBe(s.refresh);
      expect(tokens.verifyRefresh(ok.body.refreshToken)).toMatchObject({ sub: u.id, sid: s.sid });
      expect(tokens.verifyRefresh(ok.body.refreshToken).jti).not.toBe(s.jti);
      await request(server()).get('/api/auth/me').set(bearer(ok.body.accessToken)).expect(200);

      // second rotation; now the ORIGINAL token is two generations old (grace only covers the previous one)
      const ok2 = await request(server()).post('/api/auth/refresh').send({ refreshToken: ok.body.refreshToken }).expect(200);
      const reuse = await request(server()).post('/api/auth/refresh').send({ refreshToken: s.refresh }).expect(401);
      expect(reuse.body.code).toBe('REFRESH_REUSED');
      noTokensIn(reuse, s.refresh, ok.body.refreshToken, ok2.body.refreshToken);

      // the whole family is revoked: newest refresh token, access tokens
      const second = await request(server()).post('/api/auth/refresh').send({ refreshToken: ok2.body.refreshToken }).expect(401);
      expect(second.body.code).toBe('SESSION_REVOKED');
      for (const t of [ok.body.accessToken, ok2.body.accessToken, s.access]) {
        const res = await request(server()).get('/api/auth/me').set(bearer(t)).expect(401);
        expect(res.body.code).toBe('SESSION_REVOKED');
      }

      const rows = await conn.model<AuditLog>(AuditLog.name).find({ action: 'auth.refresh_reuse', actorId: u.id }).lean();
      expect(rows).toHaveLength(1);
      expect(rows[0]).toMatchObject({ targetType: 'session', targetId: s.sid, meta: { sid: s.sid } });
      const dump = JSON.stringify(rows[0]);
      for (const t of [s.refresh, ok.body.refreshToken, ok2.body.refreshToken, s.access]) expect(dump).not.toContain(t);
    });

    it('GRACE: replaying the previous refresh token right after rotation (lost response) gets a valid pair for the current jti, no theft audit, session intact', async () => {
      const u = await mkUser();
      const s = await mkSession(u);
      const first = await request(server()).post('/api/auth/refresh').send({ refreshToken: s.refresh }).expect(200);
      const currentJti = tokens.verifyRefresh(first.body.refreshToken).jti;
      for (let i = 0; i < 2; i++) {
        const retry = await request(server()).post('/api/auth/refresh').send({ refreshToken: s.refresh }).expect(200);
        expect(tokens.verifyRefresh(retry.body.refreshToken)).toMatchObject({ sid: s.sid, jti: currentJti }); // same jti: no extra rotation
        await request(server()).get('/api/auth/me').set(bearer(retry.body.accessToken)).expect(200);
      }
      expect(await redis.hget(`sess:${s.sid}`, 'jti')).toBe(currentJti);
      // the client's own (newest) token keeps working and rotates normally
      await request(server()).post('/api/auth/refresh').send({ refreshToken: first.body.refreshToken }).expect(200);
      expect(await conn.model<AuditLog>(AuditLog.name).countDocuments({ action: 'auth.refresh_reuse', actorId: u.id })).toBe(0);
    });

    it('after the 10 s window the previous token is REFRESH_REUSED: session destroyed, audit written', async () => {
      const u = await mkUser();
      const s = await mkSession(u);
      await request(server()).post('/api/auth/refresh').send({ refreshToken: s.refresh }).expect(200);
      await adminRedis.hset(`sess:${s.sid}`, 'rotatedAt', String(Date.now() - 11_000));
      const res = await request(server()).post('/api/auth/refresh').send({ refreshToken: s.refresh }).expect(401);
      expect(res.body.code).toBe('REFRESH_REUSED');
      expect(await sessions.isActive(s.sid)).toBe(false);
      expect(await conn.model<AuditLog>(AuditLog.name).countDocuments({ action: 'auth.refresh_reuse', actorId: u.id })).toBe(1);
    });

    it('the user is checked BEFORE rotation: a Mongo failure leaves the session and the presented token untouched', async () => {
      const u = await mkUser();
      const s = await mkSession(u);
      const spy = jest.spyOn(users, 'findById').mockRejectedValueOnce(new AppError('SERVICE_UNAVAILABLE', 503));
      await request(server()).post('/api/auth/refresh').send({ refreshToken: s.refresh }).expect(503);
      spy.mockRestore();
      expect(await redis.hget(`sess:${s.sid}`, 'jti')).toBe(s.jti); // nothing rotated
      await request(server()).post('/api/auth/refresh').send({ refreshToken: s.refresh }).expect(200);
    });

    it('non-web refresh reads only the body: a valid sakko_rt cookie alone is ignored, and a garbage cookie does not break a valid body', async () => {
      const u = await mkUser();
      const s = await mkSession(u);
      const a = await request(server()).post('/api/auth/refresh').set('Cookie', `sakko_rt=${s.refresh}`).send({}).expect(401);
      expect(a.body.code).toBe('UNAUTHORIZED');
      expect(await redis.hget(`sess:${s.sid}`, 'jti')).toBe(s.jti);
      await request(server()).post('/api/auth/refresh').set('Cookie', 'sakko_rt=garbage').send({ refreshToken: s.refresh }).expect(200);
    });

    it('the chain can be rotated repeatedly while each token is used once', async () => {
      const u = await mkUser();
      let { refresh } = await mkSession(u);
      for (let i = 0; i < 5; i++) {
        const res = await request(server()).post('/api/auth/refresh').send({ refreshToken: refresh }).expect(200);
        refresh = res.body.refreshToken;
      }
    });

    it('two parallel refreshes with the same token: both succeed (one rotation, one grace), the session survives, no theft audit', async () => {
      const u = await mkUser();
      const s = await mkSession(u);
      const [x, y] = await Promise.all([
        request(server()).post('/api/auth/refresh').send({ refreshToken: s.refresh }),
        request(server()).post('/api/auth/refresh').send({ refreshToken: s.refresh }),
      ]);
      expect([x.status, y.status]).toEqual([200, 200]);
      expect(tokens.verifyRefresh(x.body.refreshToken).jti).toBe(tokens.verifyRefresh(y.body.refreshToken).jti);
      expect(await sessions.isActive(s.sid)).toBe(true);
      await request(server()).get('/api/auth/me').set(bearer(x.body.accessToken)).expect(200);
      await request(server()).post('/api/auth/refresh').send({ refreshToken: y.body.refreshToken }).expect(200);
      expect(await conn.model<AuditLog>(AuditLog.name).countDocuments({ action: 'auth.refresh_reuse', actorId: u.id })).toBe(0);
    });

    it('an access token (or garbage / missing / unknown-session token) cannot be used to refresh', async () => {
      const u = await mkUser();
      const s = await mkSession(u);
      for (const body of [{ refreshToken: s.access }, { refreshToken: 'garbage' }, {}, undefined]) {
        const res = await request(server()).post('/api/auth/refresh').send(body).expect(401);
        expect(res.body.code).toBe('UNAUTHORIZED');
        noTokensIn(res, s.access);
      }
      expect(await sessions.isActive(s.sid)).toBe(true); // failed attempts must not hurt the real session
      const ghost = tokens.signRefresh(u, 'G'.repeat(32), 'j'.repeat(24));
      expect((await request(server()).post('/api/auth/refresh').send({ refreshToken: ghost }).expect(401)).body.code).toBe('SESSION_REVOKED');
    });

    it('an expired refresh token is 401 TOKEN_EXPIRED', async () => {
      const u = await mkUser();
      const s = await mkSession(u);
      const old = raw.sign(
        { sub: u.id, sid: s.sid, jti: s.jti, typ: 'refresh', exp: Math.floor(Date.now() / 1000) - 1000 },
        { secret: env().JWT_REFRESH_SECRET, issuer: 'sakko-api', audience: 'sakko' },
      );
      expect((await request(server()).post('/api/auth/refresh').send({ refreshToken: old }).expect(401)).body.code).toBe('TOKEN_EXPIRED');
    });

    it('unknown body fields are rejected (400) and a non-string token is not accepted', async () => {
      await request(server()).post('/api/auth/refresh').send({ refreshToken: 'x', extra: 1 }).expect(400);
      await request(server()).post('/api/auth/refresh').send({ refreshToken: { $ne: 1 } }).expect(400);
    });

    it('a suspended user cannot refresh and the session is destroyed', async () => {
      const u = await mkUser();
      const s = await mkSession(u);
      await users.setStatus(u.id, 'suspended', admin, 'test');
      const res = await request(server()).post('/api/auth/refresh').send({ refreshToken: s.refresh }).expect(401);
      expect(res.body.code).toBe('SESSION_REVOKED');
      expect(await sessions.isActive(s.sid)).toBe(false);
    });

    it('a refresh token whose user vanished is SESSION_REVOKED', async () => {
      const id = '64b7f0f0f0f0f0f0f0f0f0f1';
      const { sid, jti } = await sessions.create(id);
      const t = tokens.signRefresh({ id }, sid, jti);
      expect((await request(server()).post('/api/auth/refresh').send({ refreshToken: t }).expect(401)).body.code).toBe('SESSION_REVOKED');
      expect(await sessions.isActive(sid)).toBe(false);
    });
  });

  describe('cookie transport', () => {
    const attrs = (c: string) => c.split(';').map((p) => p.trim());
    const findCookie = (res: request.Response, name: string) => {
      const list = (res.headers['set-cookie'] as unknown as string[]) ?? [];
      return list.find((c) => c.startsWith(`${name}=`));
    };

    it('web refresh sets sakko_at/sakko_rt with the exact attributes and omits the tokens from the body', async () => {
      const u = await mkUser();
      const s = await mkSession(u);
      const res = await request(server())
        .post('/api/auth/refresh')
        .set({ ...WEB, ...CSRF })
        .set('Cookie', `sakko_rt=${s.refresh}`)
        .expect(200);
      expect(res.body).toEqual({ expiresIn: 900, user: { id: u.id, role: 'student', status: 'approved', firstName: 'Ali', lastName: 'Rezaei' } });
      const at = findCookie(res, 'sakko_at')!;
      const rt = findCookie(res, 'sakko_rt')!;
      expect(attrs(at)).toEqual(expect.arrayContaining(['Path=/api', 'Max-Age=2592000', 'HttpOnly', 'SameSite=Strict']));
      expect(attrs(rt)).toEqual(expect.arrayContaining(['Path=/api/auth', 'Max-Age=2592000', 'HttpOnly', 'SameSite=Strict']));
      expect(attrs(at)).not.toContain('Secure'); // only in production
      expect(attrs(rt)).not.toContain('Secure');
      expect(JSON.stringify(res.body)).not.toMatch(/eyJ/);
      expect(res.headers['cache-control']).toBe('no-store');
      // the cookie value is a real access token that works
      const accessValue = at.split(';')[0].slice('sakko_at='.length);
      await request(server()).get('/api/auth/me').set('Cookie', `sakko_at=${accessValue}`).expect(200);
    });

    it('both cookies live 30 days, so an expired-but-present access token yields TOKEN_EXPIRED (client refreshes), never a vanished-cookie UNAUTHORIZED', async () => {
      const u = await mkUser();
      const s = await mkSession(u);
      const web = await request(server()).post(`/api/probe/issue/${u.id}`).set(WEB).expect(201);
      for (const c of web.headers['set-cookie'] as unknown as string[]) expect(c).toContain('Max-Age=2592000');
      const expired = raw.sign(
        { sub: u.id, sid: s.sid, role: 'student', typ: 'access', iat: Math.floor(Date.now() / 1000) - 2000, exp: Math.floor(Date.now() / 1000) - 1000 },
        { secret: env().JWT_ACCESS_SECRET, issuer: 'sakko-api', audience: 'sakko' },
      );
      const res = await request(server()).get('/api/auth/me').set('Cookie', `sakko_at=${expired}`).expect(401);
      expect(res.body.code).toBe('TOKEN_EXPIRED');
    });

    it('in production both cookies are also Secure', async () => {
      const u = await mkUser();
      const sess = await prodApp.get(SessionStore).create(u.id);
      const refresh = tokens.signRefresh(u, sess.sid, sess.jti);
      const res = await request(prodApp.getHttpServer())
        .post('/api/auth/refresh')
        .set({ ...WEB, ...CSRF })
        .set('Cookie', `sakko_rt=${refresh}`)
        .expect(200);
      for (const name of ['sakko_at', 'sakko_rt']) {
        expect(attrs(findCookie(res, name)!)).toEqual(expect.arrayContaining(['HttpOnly', 'Secure', 'SameSite=Strict']));
      }
    });

    it('issueSession: web clients get cookies only; other clients get tokens in the body; the session is recorded', async () => {
      const u = await mkUser();
      const web = await request(server()).post(`/api/probe/issue/${u.id}`).set(WEB).set('User-Agent', 'jest-web').expect(201);
      expect(web.body.accessToken).toBeUndefined();
      expect(web.body.refreshToken).toBeUndefined();
      expect(web.body.expiresIn).toBe(900);
      expect(findCookie(web, 'sakko_at')).toBeDefined();
      expect(findCookie(web, 'sakko_rt')).toBeDefined();

      const api = await request(server()).post(`/api/probe/issue/${u.id}`).expect(201);
      expect(api.headers['set-cookie']).toBeUndefined();
      expect(api.body).toMatchObject({ expiresIn: 900, user: { id: u.id } });
      const { sid } = tokens.verifyAccess(api.body.accessToken);
      expect(tokens.verifyRefresh(api.body.refreshToken).sid).toBe(sid);
      const h = await redis.hgetall(`sess:${sid}`);
      expect(h.userId).toBe(u.id);
      await request(server()).get('/api/auth/me').set(bearer(api.body.accessToken)).expect(200);
    });

    it('a different x-sakko-client value is NOT web (tokens stay in the body)', async () => {
      const u = await mkUser();
      const res = await request(server()).post(`/api/probe/issue/${u.id}`).set('x-sakko-client', 'mobile').expect(201);
      expect(res.body.accessToken).toBeDefined();
      expect(res.headers['set-cookie']).toBeUndefined();
    });

    it('logout clears both cookies at their original paths', async () => {
      const u = await mkUser();
      const s = await mkSession(u);
      const res = await request(server()).post('/api/auth/logout').set(bearer(s.access)).expect(204);
      const at = findCookie(res, 'sakko_at')!;
      const rt = findCookie(res, 'sakko_rt')!;
      expect(attrs(at)).toEqual(expect.arrayContaining(['Path=/api', 'HttpOnly', 'SameSite=Strict']));
      expect(attrs(rt)).toEqual(expect.arrayContaining(['Path=/api/auth', 'HttpOnly', 'SameSite=Strict']));
      expect(at).toMatch(/sakko_at=;/);
      expect(at).toMatch(/Expires=Thu, 01 Jan 1970/);
      expect(rt).toMatch(/Expires=Thu, 01 Jan 1970/);
    });

    it('a reuse detection in web mode also clears the cookies', async () => {
      const u = await mkUser();
      const s = await mkSession(u);
      const r1 = await request(server()).post('/api/auth/refresh').set({ ...WEB, ...CSRF }).set('Cookie', `sakko_rt=${s.refresh}`).expect(200);
      const rt1 = (r1.headers['set-cookie'] as unknown as string[]).find((c) => c.startsWith('sakko_rt='))!.split(';')[0].slice('sakko_rt='.length);
      await request(server()).post('/api/auth/refresh').set({ ...WEB, ...CSRF }).set('Cookie', `sakko_rt=${rt1}`).expect(200);
      const res = await request(server()).post('/api/auth/refresh').set({ ...WEB, ...CSRF }).set('Cookie', `sakko_rt=${s.refresh}`).expect(401);
      expect(res.body.code).toBe('REFRESH_REUSED');
      expect(findCookie(res, 'sakko_at')).toMatch(/1970/);
      expect(findCookie(res, 'sakko_rt')).toMatch(/1970/);
    });

    it('web mode reads the refresh token only from the cookie, never from the body', async () => {
      const u = await mkUser();
      const s = await mkSession(u);
      const res = await request(server()).post('/api/auth/refresh').set({ ...WEB, ...CSRF }).send({ refreshToken: s.refresh }).expect(401);
      expect(res.body.code).toBe('UNAUTHORIZED');
      expect(await sessions.isActive(s.sid)).toBe(true);
    });
  });

  describe('CSRF header on cookie-authenticated unsafe requests', () => {
    it('cookie-authenticated POST without x-requested-with is 403 CSRF_HEADER_REQUIRED and has no effect', async () => {
      const u = await mkUser();
      const s = await mkSession(u);
      const cookie = `sakko_at=${s.access}`;
      for (const headers of [{}, { 'x-requested-with': 'XMLHttpRequest' }, { 'x-requested-with': 'SAKKO-WEB' }, { 'x-requested-with': '' }]) {
        const res = await request(server()).post('/api/auth/logout').set('Cookie', cookie).set(headers).expect(403);
        expect(res.body.code).toBe('CSRF_HEADER_REQUIRED');
      }
      expect(await sessions.isActive(s.sid)).toBe(true); // the forged logout did nothing
      await request(server()).post('/api/probe/write').set('Cookie', cookie).expect(403);
      await request(server()).post('/api/auth/logout-all').set('Cookie', cookie).expect(403);
      expect(await sessions.isActive(s.sid)).toBe(true);
      await request(server()).post('/api/auth/logout').set('Cookie', cookie).set(CSRF).expect(204);
      expect(await sessions.isActive(s.sid)).toBe(false);
    });

    it('PUT, PATCH and DELETE are unsafe too ', async () => {
      const u = await mkUser();
      const s = await mkSession(u);
      for (const m of ['put', 'patch', 'delete'] as const) {
        const res = await request(server())[m]('/api/probe/write').set('Cookie', `sakko_at=${s.access}`).expect(403);
        expect(res.body.code).toBe('CSRF_HEADER_REQUIRED');
      }
    });

    it('a bearer-authenticated POST needs no such header', async () => {
      const u = await mkUser();
      const s = await mkSession(u);
      await request(server()).post('/api/probe/write').set(bearer(s.access)).expect(201);
    });

    it('GET with a cookie needs no header', async () => {
      const u = await mkUser();
      const s = await mkSession(u);
      await request(server()).get('/api/auth/me').set('Cookie', `sakko_at=${s.access}`).expect(200);
      await request(server()).head('/api/auth/me').set('Cookie', `sakko_at=${s.access}`).expect(200);
    });

    it('cookie-mode refresh without the header is 403 and does not rotate the token', async () => {
      const u = await mkUser();
      const s = await mkSession(u);
      const res = await request(server()).post('/api/auth/refresh').set(WEB).set('Cookie', `sakko_rt=${s.refresh}`).expect(403);
      expect(res.body.code).toBe('CSRF_HEADER_REQUIRED');
      await request(server()).post('/api/auth/refresh').set({ ...WEB, ...CSRF }).set('Cookie', `sakko_rt=${s.refresh}`).expect(200);
    });

    it('a CSRF failure is reported only after the token itself verified (garbage cookie stays 401)', async () => {
      const res = await request(server()).post('/api/auth/logout').set('Cookie', 'sakko_at=garbage').expect(401);
      expect(res.body.code).toBe('UNAUTHORIZED');
    });
  });

  describe('roles and account-status guards', () => {
    it('@Roles allows the DB role and denies others with 403 FORBIDDEN_ROLE', async () => {
      const student = await mkSession(await mkUser('student'));
      const su = await mkSession(await mkUser('super_admin'));
      expect((await request(server()).get('/api/probe/admin').set(bearer(student.access)).expect(403)).body.code).toBe('FORBIDDEN_ROLE');
      await request(server()).get('/api/probe/admin').set(bearer(su.access)).expect(200);
      await request(server()).get('/api/probe/admin').expect(401);
    });

    it('the role claim inside the token is not trusted: a student token claiming super_admin is still a student', async () => {
      const u = await mkUser('student');
      const s = await mkSession(u);
      const lying = tokens.signAccess({ id: u.id, role: 'super_admin' }, s.sid);
      expect((await request(server()).get('/api/probe/admin').set(bearer(lying)).expect(403)).body.code).toBe('FORBIDDEN_ROLE');
      expect((await request(server()).get('/api/auth/me').set(bearer(lying)).expect(200)).body.role).toBe('student');
    });

    it('a @Roles route marked @Public is denied (no user), not silently open', async () => {
      await request(server()).get('/api/probe/public-admin').expect(401);
    });

    it('@RequireApproved gives 403 ACCOUNT_NOT_APPROVED for non-approved accounts', async () => {
      const pending = await mkUser('student', 'unverified');
      const s = await mkSession(pending);
      expect((await request(server()).get('/api/probe/approved').set(bearer(s.access)).expect(403)).body.code).toBe('ACCOUNT_NOT_APPROVED');
      const ok = await mkSession(await mkUser('student', 'approved'));
      await request(server()).get('/api/probe/approved').set(bearer(ok.access)).expect(200);
    });
  });

  describe('fail closed', () => {
    it('Redis outage is 503 SERVICE_UNAVAILABLE, never an authenticated request', async () => {
      const u = await mkUser();
      const s = await mkSession(u);
      const spy = jest.spyOn(app.get(SessionStore), 'isActive').mockRejectedValueOnce(new AppError('SERVICE_UNAVAILABLE', 503));
      const res = await request(server()).get('/api/auth/me').set(bearer(s.access)).expect(503);
      expect(res.body.code).toBe('SERVICE_UNAVAILABLE');
      spy.mockRestore();
    });
  });
});
