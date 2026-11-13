import { verify as argonVerify } from '@node-rs/argon2';
import mongoose, { type Connection } from 'mongoose';
import { backfillSearchNames, seedAdmin } from '../src/admin/seed-admin';
import { run } from '../src/admin/seed-admin-cli';
import { User, UserSchema } from '../src/users/user.schema';
import { requireEnv } from './helpers/env';
import { assertTestDbName, connectTestMongo, dropTestDb, rewriteDbName } from './helpers/mongo';

const NID = '0499370899';
const MOBILE = '09123456789';
const PASSWORD = 'Sup3r-Secret-pass-1';
const PASSWORD_2 = 'An0ther-Secret-pass-2';
const input = { nationalId: NID, mobile: MOBILE, password: PASSWORD };

describe('seed:admin (real Mongo)', () => {
  let conn: Connection;
  const col = () => conn.db!.collection('users');
  const hashOf = async () => (await col().findOne({ nationalId: NID }))!.passwordHash as string;

  beforeAll(async () => {
    conn = await connectTestMongo('seedadmin');
  });
  afterAll(async () => {
    await dropTestDb(conn);
  });
  beforeEach(async () => {
    await col().deleteMany({});
  });

  it('creates an approved super_admin; a second run leaves exactly ONE user with the same id and the same password hash', async () => {
    const id1 = await seedAdmin(conn, input);
    const first = await hashOf();
    const id2 = await seedAdmin(conn, { ...input, password: PASSWORD_2 }); // different password but no force
    expect(id2).toBe(id1);
    expect(await col().countDocuments({})).toBe(1);
    expect(await hashOf()).toBe(first);
    const u = (await col().findOne({}))!;
    expect(u).toMatchObject({ role: 'super_admin', status: 'approved', nationalId: NID, mobile: MOBILE, firstName: 'مدیر', lastName: 'سامانه', searchName: 'مدیرسامانه' });
    expect(await argonVerify(first, PASSWORD)).toBe(true);
    expect(first).toMatch(/^\$argon2id\$/);
    expect(first).not.toContain(PASSWORD);
  });

  it('rotates the password hash only with forcePassword, and re-approves a suspended seeded admin', async () => {
    await seedAdmin(conn, input);
    await col().updateOne({ nationalId: NID }, { $set: { status: 'suspended' } });
    await seedAdmin(conn, { ...input, password: PASSWORD_2, forcePassword: true, firstName: 'علی', lastName: 'ادمین' });
    expect(await col().countDocuments({})).toBe(1);
    expect(await argonVerify(await hashOf(), PASSWORD_2)).toBe(true);
    expect(await col().findOne({})).toMatchObject({ status: 'approved', firstName: 'علی', lastName: 'ادمین', searchName: 'علیادمین' });
  });

  it('refuses a weak password and writes nothing', async () => {
    for (const password of ['short1', 'abcdefghijklmnop', '123456789012', undefined]) {
      await expect(seedAdmin(conn, { ...input, password })).rejects.toThrow(/INITIAL_ADMIN_PASSWORD/);
    }
    expect(await col().countDocuments({})).toBe(0);
  });

  it('never promotes an existing non-super_admin account and never steals another account\'s mobile', async () => {
    await col().insertOne({ nationalId: NID, mobile: '09120000001', passwordHash: 'x', role: 'student', status: 'approved' });
    await expect(seedAdmin(conn, input)).rejects.toThrow(/refusing to promote/);
    expect(await col().findOne({ nationalId: NID })).toMatchObject({ role: 'student' });
    await col().deleteMany({});
    await col().insertOne({ nationalId: '1111111112', mobile: MOBILE, passwordHash: 'x', role: 'student', status: 'approved' });
    await expect(seedAdmin(conn, input)).rejects.toThrow(/mobile/);
    expect(await col().countDocuments({})).toBe(1);
  });

  describe('CLI run()', () => {
    const uri = () => rewriteDbName(requireEnv('MONGO_URI'), conn.db!.databaseName);
    const streams = () => {
      const o: string[] = [];
      const e: string[] = [];
      return { o, e, out: { write: (s: string) => o.push(s) }, err: { write: (s: string) => e.push(s) } };
    };
    const env = (extra: Record<string, string> = {}) => ({
      INITIAL_ADMIN_NATIONAL_ID: NID, INITIAL_ADMIN_MOBILE: MOBILE, INITIAL_ADMIN_PASSWORD: PASSWORD, MONGO_URI: uri(), ...extra,
    });

    it('prints only the user id (twice, same id, one user) and never the password, national ID or mobile', async () => {
      assertTestDbName(conn.db!.databaseName);
      const a = streams();
      expect(await run(env(), ['--allow-db-name'], a.out, a.err)).toBe(0);
      const b = streams();
      expect(await run(env(), ['--allow-db-name'], b.out, b.err)).toBe(0);
      const id = (await col().findOne({ nationalId: NID }))!._id.toString();
      expect(a.o).toEqual([`${id}\n`]);
      expect(b.o).toEqual([`${id}\n`]);
      expect(await col().countDocuments({})).toBe(1);
      const everything = [...a.o, ...a.e, ...b.o, ...b.e].join('');
      for (const secret of [PASSWORD, NID, MOBILE]) expect(everything).not.toContain(secret);
    });
    it('refuses a weak password without touching the database or leaking it', async () => {
      const s = streams();
      expect(await run(env({ INITIAL_ADMIN_PASSWORD: 'weakpass1' }), ['--allow-db-name'], s.out, s.err)).toBe(1);
      expect(s.o).toEqual([]);
      expect(s.e.join('')).not.toContain('weakpass1');
      expect(await col().countDocuments({})).toBe(0);
    });
    it('DB-name guard: the itest_ database is refused without --allow-db-name; production needs --allow-production', async () => {
      const s = streams();
      expect(await run(env(), [], s.out, s.err)).toBe(1);
      expect(s.e.join('')).toMatch(/must start with "sakko"/);
      const p = streams();
      expect(await run(env({ NODE_ENV: 'production' }), ['--allow-db-name'], p.out, p.err)).toBe(1);
      expect(p.e.join('')).toMatch(/--allow-production/);
      expect(await col().countDocuments({})).toBe(0);
    });
    it('a connection failure reports a generic message (no URI, no secrets)', async () => {
      const s = streams();
      const code = await run(env({ MONGO_URI: 'mongodb://user:pw-secret@127.0.0.1:1/sakko_x?directConnection=true' }), [], s.out, s.err);
      expect(code).toBe(1);
      expect(s.e.join('')).not.toMatch(/pw-secret|127\.0\.0\.1/);
    }, 15000);
  });

  it('backfillSearchNames derives keys for users created before they existed, idempotently', async () => {
    mongoose.set('strictQuery', true);
    await col().insertMany([
      { nationalId: '1111111112', mobile: '09120000001', passwordHash: 'x', role: 'student', status: 'approved', firstName: 'علي', lastName: 'كريمي' },
      { nationalId: '1111111113', mobile: '09120000002', passwordHash: 'x', role: 'student', status: 'approved' },
    ]);
    expect(await backfillSearchNames(conn)).toBe(2);
    expect(await col().findOne({ nationalId: '1111111112' })).toMatchObject({ searchName: 'علیکریمی', searchNameRev: 'کریمیعلی' });
    expect(await backfillSearchNames(conn)).toBe(0);
    expect(User.name).toBe('User');
    expect(UserSchema.path('passwordHash')).toBeDefined();
  });
});
