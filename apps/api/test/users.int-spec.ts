import { resolve } from 'node:path';
import { Connection, Model } from 'mongoose';
import { AppError } from '../src/common/errors';
import { UsersService } from '../src/users/users.service';
import { User, UserSchema } from '../src/users/user.schema';
import { AccountStatusHistory, AccountStatusHistorySchema } from '../src/users/account-status-history.schema';
import { StudentProfile, StudentProfileSchema } from '../src/users/profiles/student-profile.schema';
import { connectTestMongo, dropTestDb } from './helpers/mongo';

try {
  process.loadEnvFile(resolve(__dirname, '../../../.env'));
} catch {
  // rely on process environment
}

const base = (n: string, m: string) => ({
  nationalId: n,
  mobile: m,
  passwordHash: 'hash-dummy',
  role: 'student' as const,
  firstName: 'Ali',
  lastName: 'Rezaei',
});
const admin = { id: 'admin1', role: 'users_admin' as const };
const system = { id: null, role: null };

describe('UsersService (real Mongo replica set)', () => {
  let conn: Connection;
  let svc: UsersService;
  let users: Model<User>;
  let history: Model<AccountStatusHistory>;
  let seq = 0;
  const nid = () => String(1000000000 + ++seq);
  const mob = () => `0912${String(1000000 + ++seq).padStart(7, '0')}`;

  beforeAll(async () => {
    conn = await connectTestMongo('users');
    users = conn.model(User.name, UserSchema) as never;
    history = conn.model(AccountStatusHistory.name, AccountStatusHistorySchema) as never;
    await users.init();
    await history.init();
    svc = new UsersService(users, history, conn);
  });
  afterAll(async () => {
    await dropTestDb(conn);
  });

  it('create stores normalised digits, defaults, and exposes no passwordHash', async () => {
    const u = await svc.create(base('۰۰۱۲۳۴۵۶۷۸', '۰۹۱۲۳۴۵۶۷۸۹'));
    expect(u).toMatchObject({ nationalId: '0012345678', mobile: '09123456789', status: 'unverified', smsInformational: true });
    expect(JSON.stringify(u)).not.toContain('hash-dummy');
    expect(await svc.findById(u.id)).not.toHaveProperty('passwordHash');
    expect(await svc.findByNationalId('۰۰۱۲۳۴۵۶۷۸')).toMatchObject({ id: u.id });
    expect(await svc.findByMobile('09123456789')).toMatchObject({ id: u.id });
    expect(await svc.findByMobile('09999999999')).toBeNull();
    expect(users.schema.path('passwordHash').options.select).toBe(false);
  });

  it('findAuthByNationalId returns the hash explicitly', async () => {
    const a = await svc.findAuthByNationalId('۰۰۱۲۳۴۵۶۷۸');
    expect(a).toMatchObject({ passwordHash: 'hash-dummy', role: 'student', status: 'unverified' });
  });

  it('duplicate nationalId -> NATIONAL_ID_TAKEN 409 without leaking the value', async () => {
    const n = nid();
    await svc.create(base(n, mob()));
    const e = await svc.create(base(n, mob())).catch((x) => x);
    expect(e).toBeInstanceOf(AppError);
    expect(e).toMatchObject({ code: 'NATIONAL_ID_TAKEN', status: 409 });
    expect(JSON.stringify({ m: e.message, d: e.details })).not.toContain(n);
    expect(e.details).toBeUndefined();
  });

  it('duplicate mobile -> MOBILE_TAKEN 409 without leaking the value', async () => {
    const m = mob();
    await svc.create(base(nid(), m));
    const e = await svc.create(base(nid(), m)).catch((x) => x);
    expect(e).toMatchObject({ code: 'MOBILE_TAKEN', status: 409 });
    expect(JSON.stringify({ m: e.message, d: e.details })).not.toContain(m);
    expect(e.details).toBeUndefined();
  });

  it('10 concurrent creates with the same nationalId -> exactly 1 success', async () => {
    const n = nid();
    const mobiles = Array.from({ length: 10 }, () => mob());
    const res = await Promise.allSettled(mobiles.map((m) => svc.create(base(n, m))));
    expect(res.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    for (const r of res.filter((r) => r.status === 'rejected')) {
      expect((r as PromiseRejectedResult).reason).toMatchObject({ code: 'NATIONAL_ID_TAKEN', status: 409 });
    }
  });

  it('setStatus writes a history row and updates status', async () => {
    const u = await svc.create(base(nid(), mob()));
    await svc.setStatus(u.id, 'pending_review', system, 'submitted');
    await svc.setStatus(u.id, 'approved', admin);
    expect((await svc.findById(u.id))?.status).toBe('approved');
    const rows = await history.find({ userId: u.id }).sort({ createdAt: 1 }).lean();
    expect(rows).toHaveLength(2);
    expect(rows[0]).toMatchObject({ from: 'unverified', to: 'pending_review', actorId: null, reason: 'submitted' });
    expect(rows[1]).toMatchObject({ from: 'pending_review', to: 'approved', actorId: 'admin1' });
    expect(await svc.isActive(u.id)).toBe(true);
    await svc.setStatus(u.id, 'suspended', admin);
    expect(await svc.isActive(u.id)).toBe(false);
  });

  it('illegal transition -> INVALID_STATUS_TRANSITION 409, no history', async () => {
    const u = await svc.create(base(nid(), mob()));
    const e = await svc.setStatus(u.id, 'approved', admin).catch((x) => x);
    expect(e).toBeInstanceOf(AppError);
    expect(e).toMatchObject({ code: 'INVALID_STATUS_TRANSITION', status: 409 });
    expect(await history.countDocuments({ userId: u.id })).toBe(0);
  });

  it('unknown user -> USER_NOT_FOUND 404', async () => {
    const e = await svc.setStatus('64b000000000000000000000', 'approved', admin).catch((x) => x);
    expect(e).toMatchObject({ code: 'USER_NOT_FOUND', status: 404 });
    expect(await svc.findById('not-an-id')).toBeNull();
    expect(await svc.isActive('64b000000000000000000000')).toBe(false);
  });

  it('blocked -> approved needs an admin actor', async () => {
    const u = await svc.create(base(nid(), mob()));
    await svc.setStatus(u.id, 'pending_review', admin);
    await svc.setStatus(u.id, 'blocked', admin);
    const e = await svc.setStatus(u.id, 'approved', system).catch((x) => x);
    expect(e).toMatchObject({ code: 'FORBIDDEN', status: 403 });
    await svc.setStatus(u.id, 'approved', admin);
    expect((await svc.findById(u.id))?.status).toBe('approved');
  });

  it('concurrent conflicting transitions: exactly one wins', async () => {
    const u = await svc.create(base(nid(), mob()));
    await svc.setStatus(u.id, 'pending_review', admin);
    const res = await Promise.allSettled([
      svc.setStatus(u.id, 'approved', admin),
      svc.setStatus(u.id, 'rejected', admin),
    ]);
    expect(res.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    const lost = res.find((r) => r.status === 'rejected') as PromiseRejectedResult;
    expect(lost.reason).toMatchObject({ code: 'INVALID_STATUS_TRANSITION', status: 409 });
    expect(await history.countDocuments({ userId: u.id })).toBe(2);
  });

  it('failed history write rolls back the status change', async () => {
    const u = await svc.create(base(nid(), mob()));
    const spy = jest.spyOn(history, 'create').mockRejectedValueOnce(new Error('boom') as never);
    await expect(svc.setStatus(u.id, 'pending_review', admin)).rejects.toThrow('boom');
    spy.mockRestore();
    expect((await svc.findById(u.id))?.status).toBe('unverified');
    expect(await history.countDocuments({ userId: u.id })).toBe(0);
  });

  it('Persian-digit nationalId / mobile collide with the Latin form', async () => {
    await svc.create(base('1234567890', '09351234567'));
    const e1 = await svc.create(base('۱۲۳۴۵۶۷۸۹۰', mob())).catch((x) => x);
    expect(e1).toMatchObject({ code: 'NATIONAL_ID_TAKEN', status: 409 });
    const e2 = await svc.create(base(nid(), '۰۹۳۵۱۲۳۴۵۶۷')).catch((x) => x);
    expect(e2).toMatchObject({ code: 'MOBILE_TAKEN', status: 409 });
  });

  it('both fields colliding at once -> NATIONAL_ID_TAKEN (fixed priority)', async () => {
    const n = nid();
    const m = mob();
    await svc.create(base(n, m));
    for (let i = 0; i < 3; i++) {
      expect(await svc.create(base(n, m)).catch((x) => x)).toMatchObject({ code: 'NATIONAL_ID_TAKEN' });
    }
  });

  it('create ignores runtime-extra fields like status', async () => {
    const dto = { ...base(nid(), mob()), status: 'approved', lastLoginAt: new Date() };
    const u = await svc.create(dto as never);
    expect(u.status).toBe('unverified');
    expect(u.lastLoginAt).toBeUndefined();
  });

  it('validation errors become value-free VALIDATION_FAILED', async () => {
    const e = await svc.create({ ...base(nid(), mob()), role: 'SECRETROLEVALUE' as never }).catch((x) => x);
    expect(e).toBeInstanceOf(AppError);
    expect(e).toMatchObject({ code: 'VALIDATION_FAILED', status: 400, details: { fields: ['role'] } });
    expect(JSON.stringify({ m: e.message, d: e.details })).not.toContain('SECRETROLEVALUE');
  });

  it('only users admins can unblock; every other role and null actor is FORBIDDEN', async () => {
    const roles = ['support', 'shop_admin', 'finance_admin', 'clubs_admin', 'judging_admin', 'content_admin', 'student', 'trainer', 'club_manager', 'organization', 'referee'] as const;
    const u = await svc.create(base(nid(), mob()));
    await svc.setStatus(u.id, 'pending_review', admin);
    await svc.setStatus(u.id, 'blocked', admin);
    for (const role of roles) {
      expect(await svc.setStatus(u.id, 'approved', { id: 'x', role }).catch((x) => x)).toMatchObject({ code: 'FORBIDDEN', status: 403 });
    }
    expect(await svc.setStatus(u.id, 'approved', { id: 'x', role: null }).catch((x) => x)).toMatchObject({ code: 'FORBIDDEN' });
    expect(await svc.setStatus(u.id, 'approved', system).catch((x) => x)).toMatchObject({ code: 'FORBIDDEN' });
    expect((await svc.findById(u.id))?.status).toBe('blocked');
    await svc.setStatus(u.id, 'approved', { id: 's1', role: 'super_admin' });
    await svc.setStatus(u.id, 'blocked', admin);
    await svc.setStatus(u.id, 'approved', { id: 'u1', role: 'users_admin' });
    expect((await svc.findById(u.id))?.status).toBe('approved');
  });

  it('profile userId is unique', async () => {
    const prof = conn.model(StudentProfile.name, StudentProfileSchema);
    await prof.init();
    await prof.create({ userId: 'u-1' });
    await expect(prof.create({ userId: 'u-1' })).rejects.toMatchObject({ code: 11000 });
  });

  it('history has {userId:1,createdAt:-1} index and reads newest first with _id tie-break', async () => {
    const idx = await history.collection.indexes();
    expect(idx.some((i) => JSON.stringify(i.key) === JSON.stringify({ userId: 1, createdAt: -1 }))).toBe(true);
    const u = await svc.create(base(nid(), mob()));
    await svc.setStatus(u.id, 'pending_review', admin);
    await svc.setStatus(u.id, 'approved', admin);
    const h = await svc.getHistory(u.id);
    expect(h.map((r) => r.to)).toEqual(['approved', 'pending_review']);
  });
});
