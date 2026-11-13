import { randomBytes } from 'node:crypto';
import { Controller, Get, Global, Module, type INestApplication } from '@nestjs/common';
import { getConnectionToken, getModelToken } from '@nestjs/mongoose';
import { Test } from '@nestjs/testing';
import type Redis from 'ioredis';
import { Types, type Connection, type Model } from 'mongoose';
import request from 'supertest';
import { AuditModule } from '../src/audit/audit.module';
import { AuditService } from '../src/audit/audit.service';
import { AuthModule } from '../src/auth/auth.module';
import { PanelModule } from '../src/panel/panel.module';
import { RegistrationScope } from '../src/auth/decorators/registration-scope.decorator';
import { SessionStore } from '../src/auth/session.store';
import { TokenService } from '../src/auth/token.service';
import { messages } from '../src/common/messages.fa';
import { ConfigModule, ENV } from '../src/config/config.module';
import { loadEnv, type Env } from '../src/config/env';
import { configureApp } from '../src/configure-app';
import { requiredDocuments, type DocumentType } from '../src/documents/document-requirements';
import { DocumentRecord } from '../src/documents/document.schema';
import { DocumentsModule } from '../src/documents/documents.module';
import { DocumentsService, MAX_PENDING_PER_USER, STALE_PENDING_MS, UPLOAD_URL_LIMIT } from '../src/documents/documents.service';
import { DocumentsSweeper, SWEEP_LOCK_KEY } from '../src/documents/documents.sweeper';
import { RedisModule } from '../src/redis/redis.module';
import { REDIS } from '../src/redis/redis.token';
import { SettingsService } from '../src/settings/settings.service';
import { DEFAULT_DOCUMENT_LIMITS } from '../src/settings/defaults';
import { StorageModule } from '../src/storage/storage.module';
import { StorageService, StorageUnavailableError } from '../src/storage/storage.service';
import type { AccountStatus, Role } from '../src/users/account-status';
import { UsersService } from '../src/users/users.service';
import { loadTestEnv } from './helpers/env';
import { connectTestMongo, dropTestDb } from './helpers/mongo';
import { TEST_DBS, connectTestRedis, dropTestRedis, testRedisUrl } from './helpers/redis';

// Real Mongo + Redis + MinIO, full HTTP stack. Run with REQUIRE_MINIO=1 so an unreachable MinIO fails instead of hiding.
loadTestEnv();
process.env.REDIS_URL = testRedisUrl(TEST_DBS.documents);

const JPEG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]), Buffer.from('JFIF\0'), randomBytes(300)]);
const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), randomBytes(300)]);
const PDF = Buffer.from('%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n');
const TEXT = Buffer.from('this is plain text pretending to be a picture '.repeat(10));
const SVG = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"><script>alert(1)</script></svg>');
const BY_MIME: Record<string, Buffer> = { 'image/jpeg': JPEG, 'image/png': PNG, 'application/pdf': PDF };
const mimeFor = (t: DocumentType) => (DEFAULT_DOCUMENT_LIMITS[t].mime.includes('application/pdf') ? 'application/pdf' : 'image/jpeg');

@Controller('probe')
class ProbeController {
  @RegistrationScope() @Get('reg') reg() { return { ok: true }; }
  @Get('plain') plain() { return { ok: true }; }
}

const sys = { id: null, role: null };
const admin = { id: 'admin1', role: 'super_admin' as const };
let seq = 0;

describe('Documents (real Mongo + Redis + MinIO, full HTTP stack)', () => {
  let conn: Connection;
  let app: INestApplication;
  let users: UsersService;
  let sessions: SessionStore;
  let tokens: TokenService;
  let audit: AuditService;
  let storage: StorageService;
  let docs: DocumentsService;
  let sweeper: DocumentsSweeper;
  let settings: SettingsService;
  let model: Model<DocumentRecord>;
  let adminRedis: Redis;
  const env = (): Env => loadEnv(process.env);
  const server = () => app.getHttpServer();
  const bearer = (t: string) => ({ Authorization: `Bearer ${t}` });

  async function mk(role: Role, status: AccountStatus = 'unverified') {
    seq += 1;
    const u = await users.create({
      nationalId: String(2500000000 + seq),
      mobile: `0916${String(3000000 + seq).padStart(7, '0')}`,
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
  async function access(u: { id: string; role: Role }) {
    const { sid } = await sessions.create(u.id, { ua: 'jest', ip: '127.0.0.1' });
    return bearer(tokens.signAccess(u, sid));
  }
  const reg = (u: { id: string }) => bearer(tokens.issueRegistration(u.id, 900));

  const upUrl = (auth: Record<string, string>, body: Record<string, unknown>) => request(server()).post('/api/documents/upload-url').set(auth).send(body);
  const complete = (auth: Record<string, string>, id: string) => request(server()).post(`/api/documents/${id}/complete`).set(auth);
  const list = (auth: Record<string, string>) => request(server()).get('/api/documents').set(auth);
  const del = (auth: Record<string, string>, id: string) => request(server()).delete(`/api/documents/${id}`).set(auth);

  /** POSTs the bytes to the presigned target exactly like a browser would. */
  async function put(upload: { url: string; fields: Record<string, string> }, bytes: Buffer, fileName = 'x.bin'): Promise<number> {
    const form = new FormData();
    for (const [k, v] of Object.entries(upload.fields)) form.append(k, v);
    form.append('file', new Blob([new Uint8Array(bytes)]), fileName);
    return (await fetch(upload.url, { method: 'POST', body: form })).status;
  }
  /** upload-url + storage POST (no complete). */
  async function stage(auth: Record<string, string>, type: DocumentType, bytes: Buffer, mime: string, declaredSize = bytes.length) {
    const r = await upUrl(auth, { type, fileName: `${type}.bin`, size: declaredSize, mime });
    expect(r.status).toBe(201);
    expect(await put(r.body.upload, bytes)).toBe(204);
    return r.body.documentId as string;
  }
  const keyOf = async (id: string) => (await model.findById(id).lean())!.key;
  const exists = async (key: string) => (await storage.head(key)) !== null;

  beforeAll(async () => {
    adminRedis = await connectTestRedis(TEST_DBS.documents);
    conn = await connectTestMongo('documents');
    @Global()
    @Module({ providers: [{ provide: getConnectionToken(), useValue: conn }], exports: [getConnectionToken()] })
    class TestMongoModule {}
    @Module({ controllers: [ProbeController] })
    class ProbeModule {}
    const mod = await Test.createTestingModule({
      imports: [ConfigModule, RedisModule, TestMongoModule, AuditModule, StorageModule, AuthModule, PanelModule, DocumentsModule, ProbeModule],
    })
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
    storage = app.get(StorageService);
    docs = app.get(DocumentsService);
    sweeper = app.get(DocumentsSweeper);
    settings = app.get(SettingsService);
    model = app.get(getModelToken(DocumentRecord.name));
    await model.init();
    const redis = app.get<Redis>(REDIS);
    if (redis.status !== 'ready') await new Promise<void>((ok) => redis.once('ready', () => ok()));
    expect(redis.options.db).toBe(TEST_DBS.documents);
  });
  afterAll(async () => {
    try {
      // Only objects this run created (rows of the throwaway db) are removed; the bucket itself stays.
      const rows = await model.find({}).select('key').lean();
      for (const r of rows) await storage.delete(r.key);
      await app?.close();
    } finally {
      await dropTestRedis(adminRedis);
      await dropTestDb(conn);
    }
  });
  afterEach(() => jest.restoreAllMocks());

  describe('happy path for each role', () => {
    const cases: [Role, 'registration' | 'access', AccountStatus][] = [
      ['student', 'registration', 'unverified'],
      ['trainer', 'access', 'unverified'],
      ['club_manager', 'access', 'pending_review'],
      ['organization', 'registration', 'unverified'],
      ['referee', 'access', 'rejected'],
    ];
    it.each(cases)('%s uploads its full required set (%s token, %s)', async (role, kind, status) => {
      const u = await mk(role, status);
      const auth = kind === 'registration' ? reg(u) : await access(u);
      const required = requiredDocuments(role);
      const ids: Record<string, string> = {};
      for (const type of required) {
        const mime = mimeFor(type);
        const id = await stage(auth, type, BY_MIME[mime], mime);
        const c = await complete(auth, id);
        expect([type, c.status, c.body]).toEqual([type, 200, { id, type, status: 'uploaded' }]);
        ids[type] = id;
      }
      const l = await list(auth);
      expect(l.status).toBe(200);
      expect(l.body).toHaveLength(required.length);
      expect(new Set(l.body.map((d: { type: string }) => d.type))).toEqual(new Set(required));
      for (const d of l.body) {
        expect(Object.keys(d).sort()).toEqual(['id', 'status', 'type']);
        expect(d.status).toBe('uploaded');
        expect(d.id).toBe(ids[d.type]);
      }
      // the object lives under the owner's prefix and is never revealed to the client
      const row = await model.findById(ids[required[0]]).lean();
      expect(row!.key).toMatch(new RegExp(`^docs/${u.id}/final/[0-9a-f-]{36}\\.(jpg|png|pdf)$`));
      expect(JSON.stringify(l.body)).not.toContain(row!.key);
    });

    it('trainer may add the optional education certificate', async () => {
      const u = await mk('trainer');
      const auth = await access(u);
      const id = await stage(auth, 'education_certificate', PDF, 'application/pdf');
      expect((await complete(auth, id)).body.status).toBe('uploaded');
    });
  });

  describe('rejections before anything is created or stored', () => {
    it('type outside the role set: 409 DOCUMENT_TYPE_NOT_ALLOWED, storage untouched, no row', async () => {
      const u = await mk('student');
      const spy = jest.spyOn(StorageService.prototype, 'createUploadTarget');
      for (const type of ['national_card', 'club_license', 'other', 'education_certificate']) {
        const r = await upUrl(reg(u), { type, fileName: 'a.jpg', size: 1000, mime: 'image/jpeg' });
        expect([type, r.status, r.body.code, r.body.message]).toEqual([type, 409, 'DOCUMENT_TYPE_NOT_ALLOWED', messages.DOCUMENT_TYPE_NOT_ALLOWED]);
      }
      expect(spy).not.toHaveBeenCalled();
      expect(await model.countDocuments({ userId: new Types.ObjectId(u.id) })).toBe(0);
    });

    it('staff roles have no documents (403 FORBIDDEN_ROLE on every route)', async () => {
      const staff = await mk('support', 'approved');
      const auth = await access(staff);
      expect((await upUrl(auth, { type: 'profile_photo', fileName: 'a.jpg', size: 1000, mime: 'image/jpeg' })).body.code).toBe('FORBIDDEN_ROLE');
      expect((await list(auth)).status).toBe(403);
    });

    it('oversize and wrong format: 422 / 415, StorageService never called, no row', async () => {
      const u = await mk('trainer');
      const auth = reg(u);
      const spies = (['createUploadTarget', 'head', 'sniff', 'delete'] as const).map((m) => jest.spyOn(StorageService.prototype, m));
      const big = await upUrl(auth, { type: 'national_card', fileName: 'a.jpg', size: DEFAULT_DOCUMENT_LIMITS.national_card.maxBytes + 1, mime: 'image/jpeg' });
      expect([big.status, big.body.code, big.body.message]).toEqual([422, 'DOCUMENT_TOO_LARGE', messages.DOCUMENT_TOO_LARGE]);
      const pdfPhoto = await upUrl(auth, { type: 'profile_photo', fileName: 'a.pdf', size: 1000, mime: 'application/pdf' });
      expect([pdfPhoto.status, pdfPhoto.body.code]).toEqual([415, 'DOCUMENT_FORMAT_NOT_ALLOWED']);
      for (const mime of ['image/svg+xml', 'text/html', 'image/gif', 'application/octet-stream', '__proto__', 'IMAGE/JPEG']) {
        const r = await upUrl(auth, { type: 'coaching_certificate', fileName: 'a', size: 1000, mime });
        expect([mime, r.status, r.body.code]).toEqual([mime, 415, 'DOCUMENT_FORMAT_NOT_ALLOWED']);
      }
      for (const s of spies) expect(s).not.toHaveBeenCalled();
      expect(await model.countDocuments({ userId: new Types.ObjectId(u.id) })).toBe(0);
    });

    it('malformed bodies are 400 VALIDATION_FAILED; the client can never send a userId', async () => {
      const u = await mk('student');
      const ok = { type: 'profile_photo', fileName: 'a.jpg', size: 1000, mime: 'image/jpeg' };
      for (const bad of [
        { ...ok, userId: new Types.ObjectId().toString() },
        { ...ok, type: 'passport' },
        { ...ok, size: 0 },
        { ...ok, size: 1.5 },
        { ...ok, size: '1000' },
        { ...ok, fileName: '' },
        { ...ok, fileName: 'x'.repeat(256) },
        { ...ok, mime: undefined },
      ]) {
        const r = await upUrl(reg(u), bad);
        expect([r.status, r.body.code]).toEqual([400, 'VALIDATION_FAILED']);
      }
    });

    it('limits come from settings: changing documents.limits changes what is accepted', async () => {
      const u = await mk('student');
      const auth = reg(u);
      const limits = structuredClone(DEFAULT_DOCUMENT_LIMITS);
      limits.profile_photo = { maxBytes: 150_000, mime: ['image/png'] };
      await settings.set('documents.limits', limits, admin);
      try {
        const tooBig = await upUrl(auth, { type: 'profile_photo', fileName: 'a.png', size: 200_000, mime: 'image/png' });
        expect([tooBig.status, tooBig.body.code]).toEqual([422, 'DOCUMENT_TOO_LARGE']);
        const jpeg = await upUrl(auth, { type: 'profile_photo', fileName: 'a.jpg', size: 1000, mime: 'image/jpeg' });
        expect([jpeg.status, jpeg.body.code]).toEqual([415, 'DOCUMENT_FORMAT_NOT_ALLOWED']);
        expect((await upUrl(auth, { type: 'profile_photo', fileName: 'a.png', size: 100_000, mime: 'image/png' })).status).toBe(201);
      } finally {
        await settings.set('documents.limits', DEFAULT_DOCUMENT_LIMITS, admin);
      }
      expect((await upUrl(auth, { type: 'profile_photo', fileName: 'a.jpg', size: 1000, mime: 'image/jpeg' })).status).toBe(201);
    });

    it('fileName is stored sanitised, never in the key', async () => {
      const u = await mk('student');
      const r = await upUrl(reg(u), { type: 'profile_photo', fileName: '../../etc/pass\u0000wd‮.jpg', size: 1000, mime: 'image/jpeg' });
      const row = await model.findById(r.body.documentId).lean();
      expect(row!.originalNameSafe).toBe('passwd.jpg');
      expect(row!.key).not.toContain('passwd');
    });
  });

  describe('authentication and registration scope', () => {
    it('access tokens of unverified, pending, rejected and approved owners all work', async () => {
      for (const status of ['unverified', 'pending_review', 'rejected', 'approved'] as const) {
        const u = await mk('student', status);
        expect([status, (await list(await access(u))).status]).toEqual([status, 200]);
      }
    });

    it('suspended and blocked owners get 401 with either token kind', async () => {
      for (const status of ['suspended', 'blocked'] as const) {
        const u = await mk('student', status);
        const a = await access(u);
        expect([status, (await list(a)).status, (await list(a)).body.code]).toEqual([status, 401, 'SESSION_REVOKED']);
        expect((await list(reg(u))).status).toBe(401);
      }
    });

    it('no token, a garbage token and a registration token in a cookie are 401', async () => {
      expect((await request(server()).get('/api/documents')).status).toBe(401);
      expect((await list(bearer('not.a.token'))).status).toBe(401);
      const u = await mk('student');
      const t = tokens.issueRegistration(u.id, 900);
      expect((await request(server()).get('/api/documents').set('Cookie', `sakko_at=${t}`)).status).toBe(401);
    });

    it('a registration token works on the document routes but is rejected everywhere else', async () => {
      const u = await mk('student');
      const auth = reg(u);
      expect((await list(auth)).status).toBe(200);
      for (const path of ['/api/probe/plain', '/api/auth/me', '/api/panel/dashboard', '/api/profile']) {
        const r = await request(server()).get(path).set(auth);
        expect([path, r.status, r.body.code]).toEqual([path, 401, 'UNAUTHORIZED']);
      }
      const logout = await request(server()).post('/api/auth/logout').set(auth);
      expect(logout.status).toBe(401);
    });

    it('a registration-only route needs the registration token; an access token is refused there', async () => {
      const u = await mk('student');
      expect((await request(server()).get('/api/probe/reg').set(reg(u))).status).toBe(200);
      expect((await request(server()).get('/api/probe/reg').set(await access(u))).status).toBe(401);
      expect((await request(server()).get('/api/probe/reg')).status).toBe(401);
    });

    it('a registration token stops working once the account is no longer unverified', async () => {
      const u = await mk('student');
      const auth = reg(u);
      expect((await list(auth)).status).toBe(200);
      await users.setStatus(u.id, 'pending_review', sys);
      expect((await list(auth)).status).toBe(401);
    });

    it('an expired registration token is 401 TOKEN_EXPIRED', async () => {
      const u = await mk('student');
      const t = tokens.issueRegistration(u.id, 1);
      await new Promise((r) => setTimeout(r, 7500)); // 1 s ttl + 5 s clock tolerance
      const r = await list(bearer(t));
      expect([r.status, r.body.code]).toEqual([401, 'TOKEN_EXPIRED']);
    }, 20000);
  });

  describe('owner isolation', () => {
    it("user B gets 404 DOCUMENT_NOT_FOUND (never 403) on A's document for complete and delete, and never sees it in the list", async () => {
      const a = await mk('student');
      const b = await mk('student');
      const authA = reg(a);
      const idPending = (await upUrl(authA, { type: 'profile_photo', fileName: 'a.jpg', size: 1000, mime: 'image/jpeg' })).body.documentId as string;
      const idDone = await stage(await access(a), 'profile_photo', JPEG, 'image/jpeg');
      await complete(authA, idDone);
      for (const authB of [reg(b), await access(b)]) {
        for (const id of [idPending, idDone]) {
          const c = await complete(authB, id);
          expect([c.status, c.body.code, c.body.message]).toEqual([404, 'DOCUMENT_NOT_FOUND', messages.DOCUMENT_NOT_FOUND]);
          const d = await del(authB, id);
          expect([d.status, d.body.code]).toEqual([404, 'DOCUMENT_NOT_FOUND']);
        }
        expect((await list(authB)).body).toEqual([]);
      }
      // identical answer for an id that does not exist at all
      const ghost = await complete(reg(b), new Types.ObjectId().toString());
      expect([ghost.status, ghost.body.code]).toEqual([404, 'DOCUMENT_NOT_FOUND']);
      expect((await complete(reg(b), 'not-an-object-id')).status).toBe(404);
      // A's rows and object are untouched
      expect(await model.countDocuments({ _id: { $in: [idPending, idDone] } })).toBe(2);
      expect(await exists(await keyOf(idDone))).toBe(true);
      expect((await model.findById(idPending).lean())!.status).toBe('pending_upload');
    });
  });

  describe('complete: content verification', () => {
    it('a text file declared and uploaded as .jpg: 422 DOCUMENT_CONTENT_INVALID, object deleted, row never uploaded', async () => {
      const u = await mk('student');
      const auth = reg(u);
      const id = await stage(auth, 'profile_photo', TEXT, 'image/jpeg');
      const key = await keyOf(id);
      expect(await exists(key)).toBe(true);
      const c = await complete(auth, id);
      expect([c.status, c.body.code, c.body.message]).toEqual([422, 'DOCUMENT_CONTENT_INVALID', messages.DOCUMENT_CONTENT_INVALID]);
      expect(await exists(key)).toBe(false);
      expect((await model.findById(id).lean())!.status).toBe('rejected_content');
      expect((await list(auth)).body).toEqual([]);
      expect((await complete(auth, id)).status).toBe(422); // stays rejected
      expect(JSON.stringify(c.body)).not.toContain('docs/');
    });

    it('an SVG with script declared as png (and as jpeg): 422 and deleted; SVG as image/svg+xml never gets an upload url', async () => {
      const u = await mk('student');
      const auth = reg(u);
      const id = await stage(auth, 'profile_photo', SVG, 'image/png');
      const key = await keyOf(id);
      expect((await complete(auth, id)).status).toBe(422);
      expect(await exists(key)).toBe(false);
      const id2 = await stage(auth, 'profile_photo', SVG, 'image/jpeg');
      expect((await complete(auth, id2)).body.code).toBe('DOCUMENT_CONTENT_INVALID');
      expect((await upUrl(auth, { type: 'profile_photo', fileName: 'a.svg', size: SVG.length, mime: 'image/svg+xml' })).status).toBe(415);
    });

    it('real PNG declared as jpeg (family mismatch) is rejected; real JPEG declared as pdf is rejected', async () => {
      const u = await mk('trainer');
      const auth = reg(u);
      const id = await stage(auth, 'profile_photo', PNG, 'image/jpeg');
      expect((await complete(auth, id)).body.code).toBe('DOCUMENT_CONTENT_INVALID');
      const id2 = await stage(auth, 'coaching_certificate', JPEG, 'application/pdf');
      expect((await complete(auth, id2)).body.code).toBe('DOCUMENT_CONTENT_INVALID');
    });

    it('complete before the upload happened: 409 DOCUMENT_NOT_UPLOADED and the row stays pending', async () => {
      const u = await mk('student');
      const auth = reg(u);
      const r = await upUrl(auth, { type: 'profile_photo', fileName: 'a.jpg', size: 1000, mime: 'image/jpeg' });
      const c = await complete(auth, r.body.documentId);
      expect([c.status, c.body.code]).toEqual([409, 'DOCUMENT_NOT_UPLOADED']);
      expect((await model.findById(r.body.documentId).lean())!.status).toBe('pending_upload');
    });

    it('the upload policy refuses a body larger than the declared size and a different content type', async () => {
      const u = await mk('student');
      const r = await upUrl(reg(u), { type: 'profile_photo', fileName: 'a.jpg', size: 200, mime: 'image/jpeg' });
      expect(await put(r.body.upload, Buffer.concat([JPEG, JPEG]))).toBeGreaterThanOrEqual(400);
      expect(await put({ ...r.body.upload, fields: { ...r.body.upload.fields, 'Content-Type': 'text/html' } }, JPEG.subarray(0, 100))).toBeGreaterThanOrEqual(400);
      expect((await complete(reg(u), r.body.documentId)).body.code).toBe('DOCUMENT_NOT_UPLOADED');
    });

    it('an object larger than the declared size that slipped through is deleted: 422 DOCUMENT_TOO_LARGE', async () => {
      const u = await mk('student');
      const auth = reg(u);
      const id = await stage(auth, 'profile_photo', JPEG, 'image/jpeg');
      await model.updateOne({ _id: id }, { $set: { declaredSize: 10 } });
      const key = await keyOf(id);
      const c = await complete(auth, id);
      expect([c.status, c.body.code]).toEqual([422, 'DOCUMENT_TOO_LARGE']);
      expect(await exists(key)).toBe(false);
    });

    it('is idempotent: repeated and parallel completes answer 200 with the same body and audit once', async () => {
      const u = await mk('student');
      const auth = reg(u);
      const id = await stage(auth, 'profile_photo', JPEG, 'image/jpeg');
      const results = await Promise.all([complete(auth, id), complete(auth, id), complete(auth, id)]);
      for (const r of results) expect([r.status, r.body]).toEqual([200, { id, type: 'profile_photo', status: 'uploaded' }]);
      const again = await complete(auth, id);
      expect([again.status, again.body.status]).toEqual([200, 'uploaded']);
      const rows = await audit.list({ action: 'document.upload', targetId: id }, { page: 1, pageSize: 10 });
      expect(rows).toHaveLength(1); // only the caller that wins the atomic pending_upload -> uploaded transition audits
    });

    it('audit carries only documentId and type', async () => {
      const u = await mk('student');
      const auth = reg(u);
      const id = await stage(auth, 'profile_photo', JPEG, 'image/jpeg');
      await complete(auth, id);
      const [row] = await audit.list({ action: 'document.upload', targetId: id }, { page: 1, pageSize: 1 });
      expect(row).toMatchObject({ actorId: u.id, actorRole: 'student', targetType: 'document', targetId: id, meta: { documentId: id, type: 'profile_photo' } });
      const text = JSON.stringify(row);
      expect(text).not.toContain('docs/');
      expect(text).not.toContain('sakko-private');
    });
  });

  describe('replacement and locking', () => {
    it('a re-upload replaces the previous one: old row replaced, old object deleted, list shows only the new one', async () => {
      const u = await mk('student');
      const auth = reg(u);
      const first = await stage(auth, 'profile_photo', JPEG, 'image/jpeg');
      await complete(auth, first);
      const oldKey = await keyOf(first);
      const second = await stage(auth, 'profile_photo', PNG, 'image/png');
      expect((await complete(auth, second)).status).toBe(200);
      expect((await model.findById(first).lean())!.status).toBe('replaced');
      expect(await exists(oldKey)).toBe(false);
      expect(await exists(await keyOf(second))).toBe(true);
      expect((await list(auth)).body).toEqual([{ id: second, type: 'profile_photo', status: 'uploaded' }]);
      expect((await complete(auth, first)).status).toBe(404); // a replaced document is gone for the user
    });

    it('an approved document is never destroyed by the user: replaced while the account is not approved, object kept; delete is 409', async () => {
      const u = await mk('trainer', 'pending_review');
      const auth = await access(u);
      const first = await stage(auth, 'national_card', JPEG, 'image/jpeg');
      await complete(auth, first);
      await model.updateOne({ _id: first }, { $set: { status: 'approved', reviewedBy: 'admin1', reviewedAt: new Date() } });
      const approvedKey = await keyOf(first);
      expect((await list(auth)).body[0].status).toBe('approved');
      const d = await del(auth, first);
      expect([d.status, d.body.code]).toEqual([409, 'DOCUMENT_LOCKED']);
      const second = await stage(auth, 'national_card', PNG, 'image/png');
      expect((await complete(auth, second)).status).toBe(200);
      expect((await model.findById(first).lean())!.status).toBe('replaced');
      expect(await exists(approvedKey)).toBe(true); // approved file kept for staff
    });

    it('on an approved account an approved document is locked: 409 on upload-url and on a complete that raced an approval', async () => {
      const u = await mk('trainer', 'pending_review');
      const auth = await access(u);
      const first = await stage(auth, 'national_card', JPEG, 'image/jpeg');
      await complete(auth, first);
      // a replacement is staged while the old one is still only `uploaded` ...
      const second = await stage(auth, 'national_card', PNG, 'image/png');
      const secondKey = await keyOf(second);
      // ... then staff approve the old document and the account
      await model.updateOne({ _id: first }, { $set: { status: 'approved' } });
      await users.setStatus(u.id, 'approved', admin);
      const c = await complete(auth, second);
      expect([c.status, c.body.code]).toEqual([409, 'DOCUMENT_LOCKED']);
      expect(await exists(secondKey)).toBe(false);
      expect((await model.findById(first).lean())!.status).toBe('approved');
      const up = await upUrl(auth, { type: 'national_card', fileName: 'a.jpg', size: 1000, mime: 'image/jpeg' });
      expect([up.status, up.body.code]).toEqual([409, 'DOCUMENT_LOCKED']);
      // other types are still free
      expect((await upUrl(auth, { type: 'coaching_certificate', fileName: 'a.pdf', size: 1000, mime: 'application/pdf' })).status).toBe(201);
    });

    it('on an approved account a rejected document may be replaced', async () => {
      const u = await mk('trainer', 'approved');
      const auth = await access(u);
      const first = await stage(auth, 'national_card', JPEG, 'image/jpeg');
      await complete(auth, first);
      await model.updateOne({ _id: first }, { $set: { status: 'rejected', rejectReason: 'unreadable' } });
      const l = (await list(auth)).body;
      expect(l).toEqual([{ id: first, type: 'national_card', status: 'rejected', rejectReason: 'unreadable' }]);
      const second = await stage(auth, 'national_card', PNG, 'image/png');
      expect((await complete(auth, second)).status).toBe(200);
      expect((await model.findById(first).lean())!.status).toBe('replaced');
    });
  });

  describe('delete', () => {
    it('deletes the row and the object for pending_upload, uploaded and rejected; audits without the key', async () => {
      const u = await mk('trainer');
      const auth = reg(u);
      const pending = (await upUrl(auth, { type: 'profile_photo', fileName: 'a.jpg', size: 1000, mime: 'image/jpeg' })).body.documentId as string;
      const uploaded = await stage(auth, 'national_card', JPEG, 'image/jpeg');
      await complete(auth, uploaded);
      const rejected = await stage(auth, 'coaching_certificate', PDF, 'application/pdf');
      await complete(auth, rejected);
      await model.updateOne({ _id: rejected }, { $set: { status: 'rejected' } });
      for (const id of [pending, uploaded, rejected]) {
        const key = await keyOf(id);
        const d = await del(auth, id);
        expect([id, d.status]).toEqual([id, 204]);
        expect(await model.findById(id).lean()).toBeNull();
        expect(await exists(key)).toBe(false);
        expect((await del(auth, id)).status).toBe(404);
        const [row] = await audit.list({ action: 'document.delete', targetId: id }, { page: 1, pageSize: 1 });
        expect(row.meta).toEqual({ documentId: id, type: expect.any(String) });
      }
      expect((await list(auth)).body).toEqual([]);
    });

    it('a rejected_content row can be deleted too', async () => {
      const u = await mk('student');
      const auth = reg(u);
      const id = await stage(auth, 'profile_photo', TEXT, 'image/jpeg');
      await complete(auth, id);
      expect((await del(auth, id)).status).toBe(204);
    });
  });

  describe('limits and housekeeping', () => {
    it('rate limit: 30 upload-urls per hour per user, then 429 with a Persian message and Retry-After', async () => {
      const u = await mk('student');
      const auth = reg(u);
      const body = { type: 'profile_photo', fileName: 'a.jpg', size: 1000, mime: 'image/jpeg' };
      // every call replaces nothing (rows stay pending), so the pending cap (30) and the hourly cap (30) coincide
      for (let i = 0; i < UPLOAD_URL_LIMIT; i += 1) expect((await upUrl(auth, body)).status).toBe(201);
      const r = await upUrl(auth, body);
      expect([r.status, r.body.code, r.body.message]).toEqual([429, 'DOCUMENT_UPLOAD_LIMIT', messages.DOCUMENT_UPLOAD_LIMIT]);
      expect(Number(r.headers['retry-after'])).toBeGreaterThan(0);
      // another user is unaffected
      const other = await mk('student');
      expect((await upUrl(reg(other), body)).status).toBe(201);
    });

    it(`pending cap: at ${MAX_PENDING_PER_USER} rows waiting for their upload, no new url is issued`, async () => {
      const u = await mk('student');
      const rows = Array.from({ length: MAX_PENDING_PER_USER }, () => ({
        userId: new Types.ObjectId(u.id), type: 'profile_photo', status: 'pending_upload',
        key: `docs/${u.id}/${new Types.ObjectId().toString()}-cap`, declaredMime: 'image/jpeg', declaredSize: 10, originalNameSafe: 'a', createdAt: new Date(), updatedAt: new Date(),
      }));
      await model.collection.insertMany(rows);
      const spy = jest.spyOn(StorageService.prototype, 'createUploadTarget');
      const r = await upUrl(reg(u), { type: 'profile_photo', fileName: 'a.jpg', size: 1000, mime: 'image/jpeg' });
      expect([r.status, r.body.code]).toEqual([429, 'DOCUMENT_UPLOAD_LIMIT']);
      expect(spy).not.toHaveBeenCalled();
    });

    it('purgeStalePending deletes pending rows older than 24 h and their objects, keeps fresh and completed ones', async () => {
      const u = await mk('trainer');
      const auth = reg(u);
      const stale = await stage(auth, 'profile_photo', JPEG, 'image/jpeg'); // object uploaded, never completed
      const fresh = await stage(auth, 'national_card', JPEG, 'image/jpeg');
      const done = await stage(auth, 'coaching_certificate', PDF, 'application/pdf');
      await complete(auth, done);
      const staleKey = await keyOf(stale);
      const freshKey = await keyOf(fresh);
      const doneKey = await keyOf(done);
      await model.collection.updateOne({ _id: new Types.ObjectId(stale) }, { $set: { createdAt: new Date(Date.now() - 25 * 3600 * 1000) } });
      await model.collection.updateOne({ _id: new Types.ObjectId(done) }, { $set: { createdAt: new Date(Date.now() - 48 * 3600 * 1000) } });
      const res = await docs.purgeStalePending();
      expect(res.failed).toBe(0);
      expect(res.purged).toBeGreaterThanOrEqual(1);
      expect(await model.findById(stale).lean()).toBeNull();
      expect(await exists(staleKey)).toBe(false);
      expect(await model.findById(fresh).lean()).not.toBeNull();
      expect(await exists(freshKey)).toBe(true);
      expect((await model.findById(done).lean())!.status).toBe('uploaded');
      expect(await exists(doneKey)).toBe(true);
    });

    it('purgeStalePending leaves a row alone when its object cannot be deleted', async () => {
      const u = await mk('student');
      const id = (await upUrl(reg(u), { type: 'profile_photo', fileName: 'a.jpg', size: 1000, mime: 'image/jpeg' })).body.documentId as string;
      await model.collection.updateOne({ _id: new Types.ObjectId(id) }, { $set: { createdAt: new Date(Date.now() - 30 * 3600 * 1000) } });
      jest.spyOn(StorageService.prototype, 'delete').mockRejectedValueOnce(new Error('boom'));
      const res = await docs.purgeStalePending();
      expect(res.failed).toBe(1);
      expect(await model.findById(id).lean()).not.toBeNull();
      expect((await docs.purgeStalePending()).failed).toBe(0);
      expect(await model.findById(id).lean()).toBeNull();
    });
  });

  describe('fix round 1', () => {
    const ago = (ms: number) => new Date(Date.now() - ms);
    const backdate = (id: string, ms: number) => model.collection.updateOne({ _id: new Types.ObjectId(id) }, { $set: { createdAt: ago(ms) } });
    const live = async (userId: string, type: string) =>
      (await model.find({ userId: new Types.ObjectId(userId), type, status: { $in: ['uploaded', 'approved'] } } as never).lean()) as unknown as { _id: Types.ObjectId; key: string }[];
    const down = () => jest.spyOn(StorageService.prototype, 'delete').mockRejectedValueOnce(new StorageUnavailableError());

    it('out-of-order completion: complete B then A leaves exactly one live row (the last completer) and one final object', async () => {
      const u = await mk('student');
      const auth = reg(u);
      const a = await stage(auth, 'profile_photo', JPEG, 'image/jpeg');
      const b = await stage(auth, 'profile_photo', PNG, 'image/png');
      expect((await complete(auth, b)).status).toBe(200);
      const bKey = await keyOf(b);
      expect((await complete(auth, a)).status).toBe(200);
      const rows = await live(u.id, 'profile_photo');
      expect(rows.map((r) => String(r._id))).toEqual([a]);
      expect((await model.findById(b).lean())!.status).toBe('replaced');
      expect(await exists(bKey)).toBe(false);
      expect((await list(auth)).body).toEqual([{ id: a, type: 'profile_photo', status: 'uploaded' }]);
    });

    it('a NEWER approved row blocks an OLDER pending complete on an approved account (no _id ordering)', async () => {
      const u = await mk('trainer', 'pending_review');
      const auth = await access(u);
      const older = await stage(auth, 'national_card', JPEG, 'image/jpeg');
      const olderUpload = await keyOf(older);
      const key = StorageService.newObjectKey(u.id, 'jpg', true);
      const newer = await model.create({ userId: new Types.ObjectId(u.id), type: 'national_card', status: 'approved', key, declaredMime: 'image/jpeg', declaredSize: 10, originalNameSafe: 'a' });
      expect(String(newer._id) > older).toBe(true);
      await users.setStatus(u.id, 'approved', admin);
      const c = await complete(auth, older);
      expect([c.status, c.body.code]).toEqual([409, 'DOCUMENT_LOCKED']);
      expect(await exists(olderUpload)).toBe(false);
      expect((await live(u.id, 'national_card')).map((r) => String(r._id))).toEqual([String(newer._id)]);
      await model.deleteOne({ _id: newer._id });
    });

    it('parallel completes of two rows of the same (user,type) leave exactly one live row', async () => {
      const u = await mk('student');
      const auth = reg(u);
      const a = await stage(auth, 'profile_photo', JPEG, 'image/jpeg');
      const b = await stage(auth, 'profile_photo', PNG, 'image/png');
      const rs = await Promise.all([complete(auth, a), complete(auth, b)]);
      for (const r of rs) expect([200, 409]).toContain(r.status);
      const rows = await live(u.id, 'profile_photo');
      expect(rows).toHaveLength(1);
      expect(await exists(rows[0].key)).toBe(true);
    });

    it('the partial unique index itself refuses a second live row', async () => {
      const u = await mk('student');
      const base = { userId: new Types.ObjectId(u.id), type: 'profile_photo', status: 'uploaded', declaredMime: 'image/jpeg', declaredSize: 1, originalNameSafe: 'a' };
      await model.create({ ...base, key: StorageService.newObjectKey(u.id, 'jpg', true) } as never);
      await expect(model.create({ ...base, status: 'approved', key: StorageService.newObjectKey(u.id, 'jpg', true) } as never)).rejects.toMatchObject({ code: 11000 });
      await model.create({ ...base, status: 'rejected', key: StorageService.newObjectKey(u.id, 'jpg', true) } as never); // rejected rows are not live
    });

    it('copy-on-complete: re-POSTing to the old upload target after complete cannot change the final object', async () => {
      const u = await mk('student');
      const auth = reg(u);
      const r = await upUrl(auth, { type: 'profile_photo', fileName: 'a.jpg', size: JPEG.length + 1000, mime: 'image/jpeg' });
      expect(await put(r.body.upload, JPEG)).toBe(204);
      const id = r.body.documentId as string;
      const uploadKey = await keyOf(id);
      expect((await complete(auth, id)).status).toBe(200);
      const row = (await model.findById(id).lean())!;
      expect(row.key).not.toBe(uploadKey);
      expect(row.key).toMatch(/^docs\/[0-9a-f]{24}\/final\//);
      expect(row.size).toBe(JPEG.length);
      // attacker swaps the bytes through the still-valid presigned policy
      const evil = Buffer.concat([JPEG.subarray(0, 20), Buffer.from('EVIL-REPLACEMENT-BYTES'.repeat(5))]);
      await put(r.body.upload, evil);
      const head = await storage.head(row.key);
      expect(head!.size).toBe(row.size);
      const dl = await fetch(await storage.createDownloadUrl(row.key));
      expect(Buffer.from(await dl.arrayBuffer()).equals(JPEG)).toBe(true);
      expect((await model.findById(id).lean())!.key).toBe(row.key);
      await storage.delete(uploadKey); // test cleanup of the orphan the re-POST recreated
    });

    it('stale pending rows (> 1 h) do not count toward the cap and are purged opportunistically; fresh ones still count', async () => {
      const u = await mk('student');
      const mkRows = (n: number, createdAt: Date) =>
        Array.from({ length: n }, () => ({
          userId: new Types.ObjectId(u.id), type: 'profile_photo', status: 'pending_upload',
          key: StorageService.newObjectKey(u.id, 'jpg'), declaredMime: 'image/jpeg', declaredSize: 10, originalNameSafe: 'a', createdAt, updatedAt: createdAt,
        }));
      await model.collection.insertMany(mkRows(MAX_PENDING_PER_USER, ago(STALE_PENDING_MS + 60_000)));
      expect((await upUrl(reg(u), { type: 'profile_photo', fileName: 'a.jpg', size: 1000, mime: 'image/jpeg' })).status).toBe(201);
      expect(await model.countDocuments({ userId: new Types.ObjectId(u.id) })).toBe(1); // 30 stale rows gone, the new one in
      await model.collection.insertMany(mkRows(MAX_PENDING_PER_USER - 1, ago(60_000)));
      expect((await upUrl(reg(u), { type: 'profile_photo', fileName: 'a.jpg', size: 1000, mime: 'image/jpeg' })).status).toBe(429);
    });

    it('complete on a row older than the stale window: 409 DOCUMENT_UPLOAD_EXPIRED, then the purge removes it and its object', async () => {
      const u = await mk('student');
      const auth = reg(u);
      const id = await stage(auth, 'profile_photo', JPEG, 'image/jpeg');
      const key = await keyOf(id);
      await backdate(id, STALE_PENDING_MS + 60_000);
      const c = await complete(auth, id);
      expect([c.status, c.body.code, c.body.message]).toEqual([409, 'DOCUMENT_UPLOAD_EXPIRED', messages.DOCUMENT_UPLOAD_EXPIRED]);
      await docs.purgeStalePending();
      expect(await model.findById(id).lean()).toBeNull();
      expect(await exists(key)).toBe(false);
    });

    it('sweeper: removes only stale pending rows and their objects; the Redis lock prevents a second run', async () => {
      await adminRedis.unlink(SWEEP_LOCK_KEY);
      const u = await mk('trainer');
      const auth = reg(u);
      const stale = await stage(auth, 'profile_photo', JPEG, 'image/jpeg');
      const fresh = await stage(auth, 'national_card', JPEG, 'image/jpeg');
      const done = await stage(auth, 'coaching_certificate', PDF, 'application/pdf');
      await complete(auth, done);
      const [staleKey, freshKey, doneKey] = [await keyOf(stale), await keyOf(fresh), await keyOf(done)];
      await backdate(stale, STALE_PENDING_MS + 60_000);
      await backdate(done, 5 * STALE_PENDING_MS);
      expect(await sweeper.runOnce()).toBe(true);
      expect(await sweeper.runOnce()).toBe(false); // lock held
      expect(await model.findById(stale).lean()).toBeNull();
      expect(await exists(staleKey)).toBe(false);
      expect((await model.findById(fresh).lean())!.status).toBe('pending_upload');
      expect(await exists(freshKey)).toBe(true);
      expect((await model.findById(done).lean())!.status).toBe('uploaded');
      expect(await exists(doneKey)).toBe(true);
      await adminRedis.unlink(SWEEP_LOCK_KEY);
    });

    it('delete tombstones first: storage failure -> 503, row `deleting` (hidden everywhere, audited), the sweeper finishes it', async () => {
      await adminRedis.unlink(SWEEP_LOCK_KEY);
      const u = await mk('student');
      const auth = reg(u);
      const id = await stage(auth, 'profile_photo', JPEG, 'image/jpeg');
      await complete(auth, id);
      const key = await keyOf(id);
      down();
      const d = await del(auth, id);
      expect([d.status, d.body.code]).toEqual([503, 'SERVICE_UNAVAILABLE']);
      expect((await model.findById(id).lean())!.status).toBe('deleting');
      expect(await exists(key)).toBe(true);
      expect((await list(auth)).body).toEqual([]);
      expect((await complete(auth, id)).status).toBe(404);
      expect((await del(auth, id)).status).toBe(404);
      expect(await live(u.id, 'profile_photo')).toHaveLength(0); // a tombstone is not live
      expect(await audit.list({ action: 'document.delete', targetId: id }, { page: 1, pageSize: 5 })).toHaveLength(1);
      expect(await sweeper.runOnce()).toBe(true);
      await adminRedis.unlink(SWEEP_LOCK_KEY);
      expect(await model.findById(id).lean()).toBeNull();
      expect(await exists(key)).toBe(false);
    });

    it('invalid content with a storage outage: 503, row already `rejected_content` (never uploaded), sweeper removes the object', async () => {
      const u = await mk('student');
      const auth = reg(u);
      const id = await stage(auth, 'profile_photo', TEXT, 'image/jpeg');
      const key = await keyOf(id);
      down();
      const c = await complete(auth, id);
      expect(c.status).toBe(503);
      const row = (await model.findById(id).lean())!;
      expect([row.status, row.cleanupKeys]).toEqual(['rejected_content', [key]]);
      expect(await exists(key)).toBe(true);
      expect((await list(auth)).body).toEqual([]);
      expect((await docs.sweepCleanup()).failed).toBe(0);
      expect(await exists(key)).toBe(false);
      expect((await model.findById(id).lean())!.cleanupKeys).toBeUndefined();
    });

    it('complete vs purge race: a purge claiming the row mid-complete wins; no new live row, no final object, previous document untouched', async () => {
      const u = await mk('student');
      const auth = reg(u);
      const prev = await stage(auth, 'profile_photo', JPEG, 'image/jpeg');
      await complete(auth, prev);
      const id = await stage(auth, 'profile_photo', PNG, 'image/png');
      const realHead = StorageService.prototype.head;
      let first = true;
      jest.spyOn(StorageService.prototype, 'head').mockImplementation(async function (this: StorageService, k: string) {
        const r = await realHead.call(this, k);
        if (first) {
          first = false;
          await backdate(id, STALE_PENDING_MS + 60_000);
          await docs.purgeStalePending();
        }
        return r;
      });
      const c = await complete(auth, id);
      jest.restoreAllMocks();
      expect([c.status, c.body.code]).toEqual([404, 'DOCUMENT_NOT_FOUND']);
      expect(await model.findById(id).lean()).toBeNull();
      expect((await live(u.id, 'profile_photo')).map((r) => String(r._id))).toEqual([prev]);
      const rows = await model.find({ userId: new Types.ObjectId(u.id) }).lean();
      expect(rows).toHaveLength(1);
      expect(await exists(rows[0].key)).toBe(true);
    });

    it('size boundary: exactly maxBytes is accepted, maxBytes + 1 is 422', async () => {
      const u = await mk('student');
      const max = DEFAULT_DOCUMENT_LIMITS.profile_photo.maxBytes;
      expect((await upUrl(reg(u), { type: 'profile_photo', fileName: 'a.jpg', size: max, mime: 'image/jpeg' })).status).toBe(201);
      const over = await upUrl(reg(u), { type: 'profile_photo', fileName: 'a.jpg', size: max + 1, mime: 'image/jpeg' });
      expect([over.status, over.body.code]).toEqual([422, 'DOCUMENT_TOO_LARGE']);
    });
  });

  it('no response or error body ever contains the bucket or an object key', async () => {
    const u = await mk('student');
    const auth = reg(u);
    const bodies: string[] = [];
    const id = await stage(auth, 'profile_photo', TEXT, 'image/jpeg');
    for (const r of [await complete(auth, id), await list(auth), await del(auth, new Types.ObjectId().toString()), await upUrl(auth, { type: 'national_card', fileName: 'a', size: 1, mime: 'image/jpeg' })]) bodies.push(JSON.stringify(r.body));
    const text = bodies.join('\n');
    expect(text).not.toMatch(/docs\/[0-9a-f]{24}/);
    expect(text).not.toContain('sakko-private');
    expect(text).not.toContain('19000');
  });
});
