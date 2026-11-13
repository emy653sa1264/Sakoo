import { Global, Logger, Module, type INestApplication } from '@nestjs/common';
import { getConnectionToken, getModelToken } from '@nestjs/mongoose';
import { Test } from '@nestjs/testing';
import type Redis from 'ioredis';
import { Types, type Connection, type Model } from 'mongoose';
import request from 'supertest';
import { AdminModule } from '../src/admin/admin.module';
import { AuditModule } from '../src/audit/audit.module';
import { AuditService } from '../src/audit/audit.service';
import { AuthModule } from '../src/auth/auth.module';
import { SessionStore } from '../src/auth/session.store';
import { TokenService } from '../src/auth/token.service';
import { ConfigModule, ENV } from '../src/config/config.module';
import { loadEnv, type Env } from '../src/config/env';
import { configureApp } from '../src/configure-app';
import { ACCOUNT_EVENTS } from '../src/documents/account-events';
import { requiredDocuments, type DocumentType } from '../src/documents/document-requirements';
import { DocumentRecord } from '../src/documents/document.schema';
import { RedisModule } from '../src/redis/redis.module';
import { REDIS } from '../src/redis/redis.token';
import { StorageModule } from '../src/storage/storage.module';
import { StorageService } from '../src/storage/storage.service';
import type { AccountStatus, Role } from '../src/users/account-status';
import { UsersService } from '../src/users/users.service';
import { loadTestEnv } from './helpers/env';
import { connectTestMongo, dropTestDb } from './helpers/mongo';
import { TEST_DBS, connectTestRedis, dropTestRedis, testRedisUrl } from './helpers/redis';

loadTestEnv();
process.env.REDIS_URL = testRedisUrl(TEST_DBS.adminDocuments);

let seq = 0;

describe('Admin documents review (real Mongo + Redis, full HTTP stack)', () => {
  let conn: Connection;
  let app: INestApplication;
  let users: UsersService;
  let sessions: SessionStore;
  let tokens: TokenService;
  let audit: AuditService;
  let model: Model<DocumentRecord>;
  let adminRedis: Redis;
  const events: { kind: string; id: string; reason?: string }[] = [];
  const logLines: string[] = [];
  const errorBodies: string[] = [];
  const env = (): Env => loadEnv(process.env);
  const server = () => app.getHttpServer();
  const col = (name: string) => conn.db!.collection(name);

  async function mk(role: Role, status: AccountStatus) {
    seq += 1;
    const u = await users.create({
      nationalId: String(3600000000 + seq),
      mobile: `0917${String(4000000 + seq).padStart(7, '0')}`,
      passwordHash: 'hash-dummy-never-shown',
      role,
      firstName: 'Sara',
      lastName: 'Karimi',
    });
    if (status !== 'unverified') await col('users').updateOne({ _id: new Types.ObjectId(u.id) }, { $set: { status } });
    const { sid } = await sessions.create(u.id, { ua: 'jest', ip: '127.0.0.1' });
    return { id: u.id, role, header: { Authorization: `Bearer ${tokens.signAccess({ id: u.id, role } as never, sid)}` } };
  }
  type Acct = Awaited<ReturnType<typeof mk>>;

  /** A content-validated `uploaded` row (what Task 12 `complete` leaves behind). */
  async function seedDoc(owner: { id: string }, type: DocumentType, status: 'uploaded' | 'approved' = 'uploaded') {
    const key = StorageService.newObjectKey(owner.id, 'jpg', true);
    const d = await model.create({
      userId: new Types.ObjectId(owner.id), type, status, key, declaredMime: 'image/jpeg', declaredSize: 10,
      originalNameSafe: 'a.jpg', sniffedMime: 'image/jpeg', size: 10, uploadedAt: new Date(),
    });
    return { id: String(d._id), key };
  }
  async function seedAll(owner: { id: string; role: Role }) {
    const out: Record<string, string> = {};
    for (const t of requiredDocuments(owner.role)) out[t] = (await seedDoc(owner, t)).id;
    return out;
  }
  const approve = (a: Acct, id: string) => request(server()).post(`/api/admin/documents/${id}/approve`).set(a.header);
  const reject = (a: Acct, id: string, body: Record<string, unknown> = { reason: 'تصویر ناخوانا است' }) =>
    request(server()).post(`/api/admin/documents/${id}/reject`).set(a.header).send(body);
  const urlOf = (a: Acct, id: string) => request(server()).get(`/api/admin/documents/${id}/url`).set(a.header);
  const queue = (a: Acct, qs = '') => request(server()).get(`/api/admin/documents${qs}`).set(a.header);
  const me = (a: Acct) => request(server()).get('/api/auth/me').set(a.header);
  const statusOf = async (id: string) => (await col('users').findOne({ _id: new Types.ObjectId(id) }))!.status as string;
  const historyOf = (id: string) => col('account_status_history').find({ userId: id }).toArray();
  const keep = (res: request.Response) => {
    if (res.status >= 400) errorBodies.push(JSON.stringify(res.body));
    return res;
  };

  let admin: Acct;

  beforeAll(async () => {
    adminRedis = await connectTestRedis(TEST_DBS.adminDocuments);
    conn = await connectTestMongo('admindocs');
    for (const m of ['log', 'error', 'warn', 'debug', 'verbose', 'fatal'] as const) {
      jest.spyOn(Logger.prototype, m).mockImplementation((...a: unknown[]) => void logLines.push(a.map(String).join(' ')));
    }
    @Global()
    @Module({ providers: [{ provide: getConnectionToken(), useValue: conn }], exports: [getConnectionToken()] })
    class TestMongoModule {}
    const mod = await Test.createTestingModule({
      imports: [ConfigModule, RedisModule, TestMongoModule, AuditModule, StorageModule, AuthModule, AdminModule],
    })
      .overrideProvider(ENV)
      .useValue(env())
      .overrideProvider(ACCOUNT_EVENTS)
      .useValue({
        registrationSubmitted: async () => undefined,
        accountApproved: async (id: string) => void events.push({ kind: 'approved', id }),
        accountRejected: async (id: string, reason: string) => void events.push({ kind: 'rejected', id, reason }),
      })
      .compile();
    app = mod.createNestApplication({ logger: false });
    configureApp(app, env());
    await app.init();
    users = app.get(UsersService);
    sessions = app.get(SessionStore);
    tokens = app.get(TokenService);
    audit = app.get(AuditService);
    model = app.get(getModelToken(DocumentRecord.name));
    await model.init();
    await conn.model('User').init();
    const redis = app.get<Redis>(REDIS);
    if (redis.status !== 'ready') await new Promise<void>((ok) => redis.once('ready', () => ok()));
    expect(redis.options.db).toBe(TEST_DBS.adminDocuments);
    admin = await mk('users_admin', 'approved');
  });
  afterAll(async () => {
    try {
      await app?.close();
    } finally {
      jest.restoreAllMocks();
      await dropTestRedis(adminRedis);
      await dropTestDb(conn);
    }
  });

  describe('permissions', () => {
    it.each(['student', 'trainer', 'finance_admin', 'support'] as Role[])('%s gets 403 on every route; no token gets 401', async (role) => {
      const other = await mk(role, 'approved');
      const owner = await mk('trainer', 'pending_review');
      const d = await seedDoc(owner, 'profile_photo');
      expect((await queue(other)).status).toBe(403);
      expect((await urlOf(other, d.id)).status).toBe(403);
      expect((await approve(other, d.id)).status).toBe(403);
      expect((await reject(other, d.id)).status).toBe(403);
      expect((await request(server()).get('/api/admin/documents')).status).toBe(401);
      expect((await model.findById(d.id).lean())!.status).toBe('uploaded');
    });
  });

  describe('queue', () => {
    it('lists uploaded documents oldest first with filters ANDed and no key/bucket in the body', async () => {
      const t = await mk('trainer', 'pending_review');
      const r = await mk('referee', 'pending_review');
      await col('users').updateOne({ _id: new Types.ObjectId(t.id) }, { $set: { provinceId: 'a'.repeat(24), sportId: 'b'.repeat(24) } });
      const d1 = await seedDoc(t, 'profile_photo');
      await seedDoc(r, 'profile_photo');
      const res = await keep(await queue(admin, `?role=trainer&provinceId=${'a'.repeat(24)}&provinceId=${'c'.repeat(24)}&sportId=${'b'.repeat(24)}`));
      expect(res.status).toBe(200);
      expect(res.body.total).toBe(1);
      expect(res.body.items[0]).toMatchObject({ id: d1.id, type: 'profile_photo', status: 'uploaded', owner: { id: t.id, role: 'trainer' } });
      const text = JSON.stringify(res.body);
      expect(text).not.toContain(d1.key);
      expect(text).not.toMatch(/passwordHash|nationalId|mobile|"key"/);
      expect(res.headers['cache-control']).toBe('no-store');
      const all = await queue(admin, '?page=1&pageSize=100');
      const times = (all.body.items as { uploadedAt: string }[]).map((i) => i.uploadedAt);
      expect([...times].sort()).toEqual(times);
    });

    it('rejects bad filters with 400', async () => {
      expect((await queue(admin, '?status=pending_upload')).status).toBe(400);
      expect((await queue(admin, '?provinceId=nope')).status).toBe(400);
      expect((await queue(admin, '?pageSize=1000')).status).toBe(400);
    });
  });

  describe('approval', () => {
    it('a trainer with all required documents approved flips pending_review -> approved, with one event', async () => {
      const t = await mk('trainer', 'pending_review');
      const ids = await seedAll(t);
      const [a, b, c] = Object.values(ids);
      const r1 = await approve(admin, a);
      expect(r1.status).toBe(200);
      expect(r1.body).toMatchObject({ status: 'approved', accountStatus: 'pending_review' });
      expect((await approve(admin, b)).body.accountStatus).toBe('pending_review');
      const r3 = await approve(admin, c);
      expect(r3.body.accountStatus).toBe('approved');
      expect(await statusOf(t.id)).toBe('approved');
      expect(events.filter((e) => e.kind === 'approved' && e.id === t.id)).toHaveLength(1);
      const rows = await audit.list({ action: 'document.approve', targetId: c }, { page: 1, pageSize: 10 });
      expect(JSON.stringify(rows)).not.toMatch(/"key"|docs\//);
    });

    it('concurrent approval of the last two documents: exactly one transition and no error', async () => {
      const t = await mk('trainer', 'pending_review');
      const [a, b, c] = Object.values(await seedAll(t));
      expect((await approve(admin, a)).status).toBe(200);
      const both = await Promise.all([approve(admin, b), approve(admin, c)]);
      expect(both.map((r) => r.status)).toEqual([200, 200]);
      expect(await statusOf(t.id)).toBe('approved');
      expect((await historyOf(t.id)).filter((h) => h.to === 'approved')).toHaveLength(1);
      expect(events.filter((e) => e.kind === 'approved' && e.id === t.id)).toHaveLength(1);
    });

    it('approving twice or approving a non-uploaded document is 409; unknown id is 404', async () => {
      const t = await mk('trainer', 'pending_review');
      const d = await seedDoc(t, 'profile_photo');
      expect((await approve(admin, d.id)).status).toBe(200);
      const again = await keep(await approve(admin, d.id));
      expect(again.status).toBe(409);
      expect(again.body.code).toBe('DOCUMENT_NOT_REVIEWABLE');
      expect((await approve(admin, 'f'.repeat(24))).status).toBe(404);
      expect((await approve(admin, 'not-an-id')).status).toBe(404);
    });

    it('an approved document stays locked for its owner (Task 12 rules intact)', async () => {
      const t = await mk('trainer', 'approved');
      const d = await seedDoc(t, 'profile_photo', 'approved');
      const del = await request(server()).delete(`/api/documents/${d.id}`).set(t.header);
      expect([409, 404]).toContain(del.status);
      expect((await model.findById(d.id).lean())!.status).toBe('approved');
    });
  });

  describe('rejection', () => {
    it('one rejection rejects the account; the reason is visible through GET /api/auth/me and in the history', async () => {
      const t = await mk('trainer', 'pending_review');
      const [a, b] = Object.values(await seedAll(t));
      await approve(admin, a);
      const res = await reject(admin, b, { reason: '  عکس ناخوانا است  ' });
      expect(res.status).toBe(200);
      expect(res.body).toMatchObject({ status: 'rejected', accountStatus: 'rejected' });
      expect(await statusOf(t.id)).toBe('rejected');
      const m = await me(t);
      expect(m.status).toBe(200);
      expect(m.body.statusReason).toBe('عکس ناخوانا است');
      const hist = (await historyOf(t.id)).find((h) => h.to === 'rejected');
      expect(hist?.reason).toBe('عکس ناخوانا است');
      expect(events.filter((e) => e.kind === 'rejected' && e.id === t.id)).toEqual([{ kind: 'rejected', id: t.id, reason: 'عکس ناخوانا است' }]);
      // the rejected document shows its reason to the owner
      const mine = await request(server()).get('/api/documents').set(t.header);
      expect(mine.body.find((x: { id: string }) => x.id === b)).toMatchObject({ status: 'rejected', rejectReason: 'عکس ناخوانا است' });
    });

    it('missing, short or whitespace-only reasons are 400 and change nothing', async () => {
      const t = await mk('trainer', 'pending_review');
      const d = await seedDoc(t, 'profile_photo');
      for (const body of [{}, { reason: '' }, { reason: 'abcd' }, { reason: '     ' }, { reason: 5 }, { reason: 'x'.repeat(501) }, { reason: 'خوب است', extra: 1 }]) {
        const r = await keep(await reject(admin, d.id, body));
        expect(r.status).toBe(400);
        expect(r.body.code).toBe('VALIDATION_FAILED');
      }
      expect((await model.findById(d.id).lean())!.status).toBe('uploaded');
      expect(await statusOf(t.id)).toBe('pending_review');
    });

    it('an optional document rejection does not reject the account', async () => {
      const t = await mk('trainer', 'pending_review');
      const d = await seedDoc(t, 'education_certificate');
      expect((await reject(admin, d.id)).body).toMatchObject({ status: 'rejected', accountStatus: 'pending_review' });
    });

    it('rejecting an already reviewed document is 409', async () => {
      const t = await mk('trainer', 'pending_review');
      const d = await seedDoc(t, 'profile_photo');
      await reject(admin, d.id);
      expect((await reject(admin, d.id)).status).toBe(409);
    });
  });

  describe('students', () => {
    it('auto-approve as soon as the photo passes validation on a submitted registration (no staff action)', async () => {
      const s = await mk('student', 'pending_review');
      const key = StorageService.newObjectKey(s.id, 'jpg', true);
      await model.create({
        userId: new Types.ObjectId(s.id), type: 'profile_photo', status: 'uploaded', key, declaredMime: 'image/jpeg',
        declaredSize: 10, originalNameSafe: 'a.jpg', uploadedAt: new Date(),
      });
      const svc = app.get((await import('../src/documents/documents.service')).DocumentsService);
      expect(await svc.evaluateAccount(s.id)).toBe(true);
      expect(await statusOf(s.id)).toBe('approved');
      expect(await svc.evaluateAccount(s.id)).toBe(false);
      expect(events.filter((e) => e.kind === 'approved' && e.id === s.id)).toHaveLength(1);
    });

    it('does not approve an unverified student or one without a photo', async () => {
      const svc = app.get((await import('../src/documents/documents.service')).DocumentsService);
      const u = await mk('student', 'unverified');
      await seedDoc(u, 'profile_photo');
      expect(await svc.evaluateAccount(u.id)).toBe(false);
      const p = await mk('student', 'pending_review');
      expect(await svc.evaluateAccount(p.id)).toBe(false);
      expect(await statusOf(p.id)).toBe('pending_review');
    });

    it('a trainer is never auto-approved from merely uploaded documents', async () => {
      const svc = app.get((await import('../src/documents/documents.service')).DocumentsService);
      const t = await mk('trainer', 'pending_review');
      await seedAll(t);
      expect(await svc.evaluateAccount(t.id)).toBe(false);
    });
  });

  describe('signed URL', () => {
    it('returns a 5-minute URL, writes a document.view audit row without key/bucket, and never caches', async () => {
      const t = await mk('trainer', 'pending_review');
      const d = await seedDoc(t, 'national_card');
      const res = await urlOf(admin, d.id);
      expect(res.status).toBe(200);
      expect(res.body.expiresInSeconds).toBe(300);
      expect(res.body.url).toMatch(/X-Amz-Expires=300/);
      expect(res.headers['cache-control']).toBe('no-store');
      const rows = await audit.list({ action: 'document.view', targetId: d.id }, { page: 1, pageSize: 10 });
      const text = JSON.stringify(rows);
      expect(text).toContain('document.view');
      expect(text).toContain(admin.id);
      expect(text).not.toContain(d.key);
      expect(text).not.toMatch(/docs\/|X-Amz|bucket/i);
    });

    it('is 404 for unknown ids and for documents not yet uploaded', async () => {
      const t = await mk('trainer', 'unverified');
      const key = StorageService.newObjectKey(t.id, 'jpg');
      const pend = await model.create({
        userId: new Types.ObjectId(t.id), type: 'profile_photo', status: 'pending_upload', key, declaredMime: 'image/jpeg', declaredSize: 10, originalNameSafe: 'a.jpg',
      });
      expect((await urlOf(admin, String(pend._id))).status).toBe(404);
      expect((await urlOf(admin, 'e'.repeat(24))).status).toBe(404);
    });
  });

  it('no error body, log line or audit meta ever contained an object key or a seeded national ID / mobile', async () => {
    const blob = [...errorBodies, ...logLines].join('\n');
    expect(blob).not.toMatch(/docs\//);
    expect(blob).not.toMatch(/36000000\d\d|0917\d{7}/);
    const all = JSON.stringify(await audit.list({}, { page: 1, pageSize: 100 }));
    expect(all).not.toMatch(/docs\//);
    expect(all).not.toMatch(/36000000\d\d|0917\d{7}/);
  });
});
