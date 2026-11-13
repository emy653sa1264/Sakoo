import { Controller, Get, Global, Module, Req, type INestApplication } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { getConnectionToken } from '@nestjs/mongoose';
import { Test } from '@nestjs/testing';
import type Redis from 'ioredis';
import type { Connection } from 'mongoose';
import request from 'supertest';
import { AuditModule } from '../src/audit/audit.module';
import { AuthModule } from '../src/auth/auth.module';
import type { AuthedRequest } from '../src/auth/auth.types';
import { SessionStore } from '../src/auth/session.store';
import { TokenService } from '../src/auth/token.service';
import { ConfigModule, ENV } from '../src/config/config.module';
import { loadEnv, type Env } from '../src/config/env';
import { configureApp } from '../src/configure-app';
import { PanelModule } from '../src/panel/panel.module';
import { Can } from '../src/rbac/can.decorator';
import { RedisModule } from '../src/redis/redis.module';
import { REDIS } from '../src/redis/redis.token';
import { ROLES, type AccountStatus, type Role } from '../src/users/account-status';
import { UsersService } from '../src/users/users.service';
import { loadTestEnv } from './helpers/env';
import { connectTestMongo, dropTestDb } from './helpers/mongo';
import { TEST_DBS, connectTestRedis, dropTestRedis, testRedisUrl } from './helpers/redis';

loadTestEnv();
process.env.REDIS_URL = testRedisUrl(TEST_DBS.panel);

/** Test-only routes exercising @Can through the real global guard chain. */
@Controller('probe')
class PolicyProbeController {
  @Can('manage_settings') @Get('settings') settings(@Req() req: AuthedRequest) { return { scope: req.policyScope }; }
  @Can('view_student_profile') @Get('students') students(@Req() req: AuthedRequest) { return { scope: req.policyScope }; }
  @Can('cast_referee_vote') @Get('vote') vote(@Req() req: AuthedRequest) { return { scope: req.policyScope }; }
  @Get('plain') plain() { return { ok: true }; }
}

const END_USERS = ['student', 'trainer', 'club_manager', 'organization', 'referee'] as const;
const HOMES: Record<(typeof END_USERS)[number], { path: string; keys: string[] }> = {
  student: { path: '/api/panel/student/home', keys: ['dashboard', 'profile', 'my_coach', 'training_history', 'certificate_request', 'my_certificates', 'my_orders', 'wallet', 'favorites', 'support', 'settings'] },
  trainer: {
    path: '/api/panel/trainer/home',
    keys: ['dashboard', 'profile', 'students', 'add_student', 'registration_requests', 'training_plan', 'daily_training_report', 'student_history', 'certificate_request', 'clubs', 'issued_certificates', 'sales', 'income_commission', 'referral_share', 'financial_report', 'notifications', 'support'],
  },
  club_manager: { path: '/api/panel/club/home', keys: ['dashboard', 'club_profile', 'club_students', 'club_coaches', 'classes_schedule', 'tuition_finance', 'documents', 'reports', 'settings'] },
  organization: { path: '/api/panel/org/home', keys: ['dashboard', 'org_profile', 'introduction_letters', 'covered_coaches', 'covered_students', 'invoices_settlement', 'contracts', 'reports', 'settings'] },
  referee: { path: '/api/panel/referee/home', keys: ['dashboard', 'judging_queue', 'case_under_review', 'my_votes', 'conflict_of_interest', 'fees_settlement', 'settings'] },
};
const STAFF = ROLES.filter((r) => !(END_USERS as readonly string[]).includes(r));
const sys = { id: null, role: null };
const admin = { id: 'admin1', role: 'super_admin' as const };
let seq = 0;

describe('Panel homes, limited views and @Can (real Mongo + Redis, full HTTP stack)', () => {
  let conn: Connection;
  let app: INestApplication;
  let users: UsersService;
  let sessions: SessionStore;
  let tokens: TokenService;
  let adminRedis: Redis;
  const env = (): Env => loadEnv(process.env);
  const server = () => app.getHttpServer();
  const bearer = (t: string) => ({ Authorization: `Bearer ${t}` });

  async function mk(role: Role, status: AccountStatus = 'approved') {
    seq += 1;
    const u = await users.create({
      nationalId: String(2100000000 + seq),
      mobile: `0914${String(1000000 + seq).padStart(7, '0')}`,
      passwordHash: 'hash-dummy-never-shown',
      role,
      firstName: 'Sara',
      lastName: 'Karimi',
    });
    if (status !== 'unverified') {
      await users.setStatus(u.id, 'pending_review', sys);
      if (status === 'approved' || status === 'suspended') await users.setStatus(u.id, 'approved', admin);
      if (status === 'rejected') await users.setStatus(u.id, 'rejected', admin);
      if (status === 'suspended') await users.setStatus(u.id, 'suspended', admin);
      if (status === 'blocked') await users.setStatus(u.id, 'blocked', admin);
    }
    return u;
  }
  /** Session + access token minted while the user is in its CURRENT status (so suspended/blocked ones still hold a token). */
  async function token(u: { id: string; role: Role }) {
    const { sid } = await sessions.create(u.id, { ua: 'jest', ip: '127.0.0.1' });
    return { sid, access: tokens.signAccess(u, sid) };
  }
  const get = (path: string, access: string) => request(server()).get(path).set(bearer(access));

  beforeAll(async () => {
    adminRedis = await connectTestRedis(TEST_DBS.panel);
    conn = await connectTestMongo('panel');
    @Global()
    @Module({ providers: [{ provide: getConnectionToken(), useValue: conn }], exports: [getConnectionToken()] })
    class TestMongoModule {}
    @Module({ controllers: [PolicyProbeController] })
    class ProbeModule {}
    const mod = await Test.createTestingModule({ imports: [ConfigModule, RedisModule, TestMongoModule, AuditModule, AuthModule, PanelModule, ProbeModule] })
      .overrideProvider(ENV)
      .useValue(env())
      .compile();
    app = mod.createNestApplication({ logger: false });
    configureApp(app, env());
    await app.init();
    users = app.get(UsersService);
    sessions = app.get(SessionStore);
    tokens = app.get(TokenService);
    const redis = app.get<Redis>(REDIS);
    if (redis.status !== 'ready') await new Promise<void>((ok) => redis.once('ready', () => ok()));
    expect(redis.options.db).toBe(TEST_DBS.panel);
  });
  afterAll(async () => {
    try {
      await app?.close();
    } finally {
      await dropTestRedis(adminRedis);
      await dropTestDb(conn);
    }
  });

  describe('role gating of the five homes', () => {
    it('every home refuses the other 4 end-user roles and the 8 staff roles with 403 FORBIDDEN_ROLE', async () => {
      const byRole = new Map<Role, string>();
      for (const role of ROLES) byRole.set(role, (await token(await mk(role))).access);
      let checked = 0;
      for (const owner of END_USERS) {
        for (const role of ROLES.filter((r) => r !== owner)) {
          const res = await get(HOMES[owner].path, byRole.get(role)!);
          expect([owner, role, res.status, res.body.code]).toEqual([owner, role, 403, 'FORBIDDEN_ROLE']);
          checked += 1;
        }
      }
      expect(STAFF).toHaveLength(8);
      expect(checked).toBe(5 * 12);
    });

    it('staff roles are also refused on /panel/dashboard and /profile', async () => {
      for (const role of STAFF) {
        const t = (await token(await mk(role))).access;
        for (const p of ['/api/panel/dashboard', '/api/profile']) expect((await get(p, t).expect(403)).body.code).toBe('FORBIDDEN_ROLE');
      }
    });
  });

  describe('approved end users', () => {
    for (const role of END_USERS) {
      it(`${role}: 200 with exactly the menu keys (${HOMES[role].keys.length}) and no PII`, async () => {
        const u = await mk(role);
        const res = await get(HOMES[role].path, (await token(u)).access).expect(200);
        expect(Object.keys(res.body).sort()).toEqual(['profileSummary', 'role', 'sections']);
        expect(res.body.role).toBe(role);
        expect(Object.keys(res.body.profileSummary).sort()).toEqual(['firstName', 'lastName', 'memberSince', 'status']);
        expect(res.body.profileSummary).toMatchObject({ firstName: 'Sara', lastName: 'Karimi', status: 'approved' });
        expect(new Date(res.body.profileSummary.memberSince).toISOString()).toBe(res.body.profileSummary.memberSince);
        const sections = res.body.sections as { key: string; label: string }[];
        expect(sections.map((s) => s.key)).toEqual(HOMES[role].keys);
        for (const s of sections) {
          expect(Object.keys(s).sort()).toEqual(['key', 'label']);
          expect(s.label.length).toBeGreaterThan(0);
        }
        const text = JSON.stringify(res.body);
        expect(text).not.toContain(u.nationalId);
        expect(text).not.toContain(u.mobile);
        expect(text).not.toMatch(/hash|password/i);
      });
    }
    it('section counts: student 11, club 9, organization 9, referee 7, trainer 17', () => {
      expect(HOMES.student.keys).toHaveLength(11);
      expect(HOMES.club_manager.keys).toHaveLength(9);
      expect(HOMES.organization.keys).toHaveLength(9);
      expect(HOMES.referee.keys).toHaveLength(7);
      expect(HOMES.trainer.keys).toHaveLength(17);
    });
    it('/panel/dashboard and /profile: limited=false with the same summary', async () => {
      for (const role of END_USERS) {
        const u = await mk(role);
        const t = (await token(u)).access;
        for (const p of ['/api/panel/dashboard', '/api/profile']) {
          const res = await get(p, t).expect(200);
          expect(Object.keys(res.body).sort()).toEqual(['limited', 'profileSummary', 'role']);
          expect(res.body).toMatchObject({ role, limited: false });
          expect(JSON.stringify(res.body)).not.toContain(u.nationalId);
        }
      }
    });
  });

  describe('pending_review and rejected', () => {
    for (const status of ['pending_review', 'rejected'] as const) {
      it(`${status}: homes 403 ACCOUNT_NOT_APPROVED, dashboard and profile 200 with limited=true`, async () => {
        for (const role of END_USERS) {
          const t = (await token(await mk(role, status))).access;
          expect((await get(HOMES[role].path, t).expect(403)).body.code).toBe('ACCOUNT_NOT_APPROVED');
          for (const p of ['/api/panel/dashboard', '/api/profile']) {
            const res = await get(p, t).expect(200);
            expect(res.body).toMatchObject({ role, limited: true, profileSummary: { status } });
          }
        }
      });
    }
  });

  describe('unverified, suspended, blocked, anonymous', () => {
    it('unverified: homes, dashboard and profile are all 403 ACCOUNT_NOT_APPROVED', async () => {
      for (const role of END_USERS) {
        const t = (await token(await mk(role, 'unverified'))).access;
        for (const p of [HOMES[role].path, '/api/panel/dashboard', '/api/profile']) expect((await get(p, t).expect(403)).body.code).toBe('ACCOUNT_NOT_APPROVED');
      }
    });
    it('suspended and blocked: a still-valid token is refused on the next request (401 SESSION_REVOKED)', async () => {
      for (const status of ['suspended', 'blocked'] as const) {
        const t = (await token(await mk('student', status))).access;
        for (const p of [HOMES.student.path, '/api/panel/dashboard', '/api/profile']) expect((await get(p, t).expect(401)).body.code).toBe('SESSION_REVOKED');
      }
    });
    it('suspending after issuing the token takes effect immediately', async () => {
      const u = await mk('student');
      const t = (await token(u)).access;
      await get(HOMES.student.path, t).expect(200);
      await users.setStatus(u.id, 'suspended', admin);
      await get(HOMES.student.path, t).expect(401);
    });
    it('no token is 401 on every panel route', async () => {
      for (const p of [...Object.values(HOMES).map((h) => h.path), '/api/panel/dashboard', '/api/profile']) await request(server()).get(p).expect(401);
    });
    it('a registration-typ token (and a refresh token) cannot call panel routes', async () => {
      const u = await mk('student');
      const { sid } = await token(u);
      const forged = new JwtService().sign({ sub: u.id, sid, role: u.role, typ: 'registration' }, { secret: env().JWT_ACCESS_SECRET, algorithm: 'HS256', expiresIn: 300 });
      for (const p of [HOMES.student.path, '/api/panel/dashboard', '/api/profile']) {
        await get(p, forged).expect(401);
        await get(p, tokens.signRefresh(u, sid, 'jti-1')).expect(401);
      }
    });
  });

  describe('transports', () => {
    it('bearer and cookie (web) modes both serve GET', async () => {
      const u = await mk('referee');
      const t = (await token(u)).access;
      const a = await get(HOMES.referee.path, t).expect(200);
      const b = await request(server()).get(HOMES.referee.path).set('x-sakko-client', 'web').set('Cookie', `sakko_at=${t}`).expect(200);
      expect(b.body).toEqual(a.body);
    });
  });

  describe('@Can through the real guard chain', () => {
    it('scope none is 403 FORBIDDEN_POLICY; otherwise 200 with the scope attached', async () => {
      const student = (await token(await mk('student'))).access;
      const referee = (await token(await mk('referee'))).access;
      const superAdmin = (await token(await mk('super_admin'))).access;
      const finance = (await token(await mk('finance_admin'))).access;
      const support = (await token(await mk('support'))).access;

      expect((await get('/api/probe/settings', student).expect(403)).body.code).toBe('FORBIDDEN_POLICY');
      expect((await get('/api/probe/settings', finance).expect(403)).body.code).toBe('FORBIDDEN_POLICY');
      expect((await get('/api/probe/settings', superAdmin).expect(200)).body).toEqual({ scope: 'all' });

      expect((await get('/api/probe/students', student).expect(200)).body).toEqual({ scope: 'self' });
      expect((await get('/api/probe/students', referee).expect(403)).body.code).toBe('FORBIDDEN_POLICY');
      expect((await get('/api/probe/students', support).expect(200)).body).toEqual({ scope: 'all' });

      expect((await get('/api/probe/vote', referee).expect(200)).body).toEqual({ scope: 'self' });
      expect((await get('/api/probe/vote', superAdmin).expect(403)).body.code).toBe('FORBIDDEN_POLICY');
    });
    it('pending_review and rejected users are refused on @Can routes and on undecorated routes (approved-by-default)', async () => {
      for (const status of ['pending_review', 'rejected'] as const) {
        const t = (await token(await mk('student', status))).access;
        expect((await get('/api/probe/students', t).expect(403)).body.code).toBe('ACCOUNT_NOT_APPROVED');
        expect((await get('/api/probe/plain', t).expect(403)).body.code).toBe('ACCOUNT_NOT_APPROVED');
      }
      const ok = (await token(await mk('student'))).access;
      await get('/api/probe/students', ok).expect(200);
      await get('/api/probe/plain', ok).expect(200);
    });
    it('guard order: Roles before Status before Policy', async () => {
      const pendingTrainer = (await token(await mk('trainer', 'pending_review'))).access;
      expect((await get(HOMES.student.path, pendingTrainer).expect(403)).body.code).toBe('FORBIDDEN_ROLE');
      expect((await get(HOMES.trainer.path, pendingTrainer).expect(403)).body.code).toBe('ACCOUNT_NOT_APPROVED');
      const pendingReferee = (await token(await mk('referee', 'pending_review'))).access;
      expect((await get('/api/probe/students', pendingReferee).expect(403)).body.code).toBe('ACCOUNT_NOT_APPROVED'); // status before policy
    });
    it('anonymous callers stay 401 and routes without @Can are unaffected', async () => {
      await request(server()).get('/api/probe/settings').expect(401);
      const student = (await token(await mk('student'))).access;
      await get('/api/probe/plain', student).expect(200);
    });
  });
});
