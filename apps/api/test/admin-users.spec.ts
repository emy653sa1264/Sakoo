import { METHOD_METADATA, PATH_METADATA } from '@nestjs/common/constants';
import { IS_PUBLIC } from '../src/auth/decorators/public.decorator';
import { CAN_KEY } from '../src/rbac/can.decorator';
import { AdminUsersController } from '../src/admin/admin-users.controller';
import { AdminUsersService } from '../src/admin/admin-users.service';
import { maskMobile } from '../src/admin/pii';
import { main as seedMain } from '../src/admin/seed-admin-cli';
import { validateSeedAdminInput, SeedAdminError } from '../src/admin/seed-admin';
import { maskNationalId } from '../src/common/input-rules';
import { nameSearchKeys } from '../src/users/users.service';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const masks = JSON.parse(readFileSync(join(__dirname, '../../../packages/vectors/mask.json'), 'utf8')) as { input: string; expected: string }[];
const NID = '0499370899'; // valid checksum
const MOBILE = '09123456789';

describe('PII masking', () => {
  it.each(masks)('maskNationalId(%j) follows the shared vectors', ({ input, expected }) => {
    expect(maskNationalId(input)).toBe(expected);
  });
  it('maskMobile keeps 4 + 4 digits and never echoes malformed input', () => {
    expect(maskMobile('09123456789')).toBe('0912***6789');
    expect(maskMobile('۰۹۱۲۳۴۵۶۷۸۹')).toBe('0912***6789');
    for (const bad of ['', '123', '9123456789', '0912345678', '091234567890', 'abcdefghijk']) expect(maskMobile(bad)).toBe('***');
  });
});

describe('nameSearchKeys', () => {
  it('is Arabic/Persian-letter, space and ZWNJ insensitive; reverse key puts the last name first', () => {
    expect(nameSearchKeys('علي', 'كريمي')).toEqual({ searchName: 'علیکریمی', searchNameRev: 'کریمیعلی' });
    expect(nameSearchKeys('سارا', 'نیک‌پور').searchName).toBe(nameSearchKeys(' سارا ', 'نیک پور').searchName);
    expect(nameSearchKeys(undefined, undefined)).toEqual({ searchName: '', searchNameRev: '' });
  });
});

describe('AdminUsersService database outage', () => {
  const named = (name: string) => Object.assign(new Error('x'), { name });
  const chain = (terminal: () => Promise<unknown>): unknown => {
    const c: Record<string, unknown> = {};
    for (const m of ['select', 'sort', 'skip', 'limit', 'lean']) c[m] = () => c;
    c.exec = terminal;
    return c;
  };
  const svc = (terminal: () => Promise<unknown>) => {
    const model = { find: () => chain(terminal), findById: () => chain(terminal), countDocuments: () => chain(terminal), exists: () => chain(terminal), updateOne: () => chain(terminal) };
    const limiter = { hit: async () => ({ allowed: true, remaining: 1, retryAfterSeconds: 0 }) };
    const none = {} as never;
    return new AdminUsersService(model as never, model as never, model as never, model as never, model as never, none, none, none, none, none, none, none, {} as never, limiter as never, none, none);
  };
  const actor = { id: 'a', role: 'users_admin' as const };

  it.each(['MongooseServerSelectionError', 'MongoNetworkError', 'MongoNotConnectedError'])('search maps %s to 503', async (name) => {
    await expect(svc(() => Promise.reject(named(name))).search(actor, {})).rejects.toMatchObject({ code: 'SERVICE_UNAVAILABLE', status: 503 });
  });
  it('detail and patch map outages to 503 too', async () => {
    const id = 'aaaaaaaaaaaaaaaaaaaaaaaa';
    await expect(svc(() => Promise.reject(named('MongoNetworkError'))).detail(actor, id)).rejects.toMatchObject({ status: 503 });
    await expect(svc(() => Promise.reject(named('MongoNetworkError'))).patch(actor, id, { gender: 'male' })).rejects.toMatchObject({ status: 503 });
  });
  it('a hanging database is cut off with 503', async () => {
    jest.useFakeTimers();
    try {
      const p = svc(() => new Promise(() => undefined)).search(actor, {}).then(() => null, (e: unknown) => e);
      await jest.advanceTimersByTimeAsync(2001);
      expect(await p).toMatchObject({ status: 503 });
    } finally {
      jest.useRealTimers();
    }
  });
  it('the rate limiter failing closed (Redis down) is a 503, never an allowed request', async () => {
    const model = {};
    const limiter = { hit: async () => { throw Object.assign(new Error('x'), { code: 'SERVICE_UNAVAILABLE', status: 503 }); } };
    const none = {} as never;
    const s = new AdminUsersService(model as never, model as never, model as never, model as never, model as never, none, none, none, none, none, none, none, {} as never, limiter as never, none, none);
    await expect(s.search(actor, {})).rejects.toMatchObject({ status: 503 });
  });
});

describe('seed:admin input rules and CLI guards (no database needed)', () => {
  const good = { nationalId: NID, mobile: MOBILE, password: 'Sup3r-Secret-pass' };
  it('accepts a valid input and applies the default names', () => {
    expect(validateSeedAdminInput(good)).toMatchObject({ nationalId: NID, mobile: MOBILE, firstName: 'مدیر', lastName: 'سامانه' });
    expect(validateSeedAdminInput({ ...good, nationalId: '۰۴۹۹۳۷۰۸۹۹', firstName: ' علی ' }).nationalId).toBe(NID);
  });
  it.each([
    ['missing password', { ...good, password: undefined }],
    ['11 chars', { ...good, password: 'Abcdefgh123' }],
    ['no digit', { ...good, password: 'Abcdefghijklmnop' }],
    ['no letter', { ...good, password: '1234567890123456' }],
    ['bad checksum', { ...good, nationalId: '0499370898' }],
    ['missing nid', { ...good, nationalId: undefined }],
    ['bad mobile', { ...good, mobile: '12345' }],
  ])('refuses: %s', (_n, input) => {
    expect(() => validateSeedAdminInput(input as never)).toThrow(SeedAdminError);
  });
  it('error messages never contain the password or the national ID', () => {
    for (const input of [{ ...good, password: 'weak1' }, { ...good, nationalId: '0499370898' }]) {
      try {
        validateSeedAdminInput(input);
        throw new Error('should have thrown');
      } catch (e) {
        expect((e as Error).message).not.toContain(input.password);
        expect((e as Error).message).not.toContain(input.nationalId);
      }
    }
  });
  it('the CLI refuses a weak password BEFORE touching the database and writes nothing to stdout', async () => {
    const out = jest.spyOn(process.stdout, 'write').mockImplementation(() => true);
    try {
      await expect(
        seedMain({ INITIAL_ADMIN_NATIONAL_ID: NID, INITIAL_ADMIN_MOBILE: MOBILE, INITIAL_ADMIN_PASSWORD: 'short1', MONGO_URI: 'mongodb://127.0.0.1:1/sakko?directConnection=true' }, []),
      ).rejects.toBeInstanceOf(SeedAdminError);
      expect(out).not.toHaveBeenCalled();
    } finally {
      out.mockRestore();
    }
  });
  it('the CLI refuses a database whose name does not start with "sakko" and production without --allow-production', async () => {
    const env = { INITIAL_ADMIN_NATIONAL_ID: NID, INITIAL_ADMIN_MOBILE: MOBILE, INITIAL_ADMIN_PASSWORD: 'Sup3r-Secret-pass' };
    await expect(seedMain({ ...env, MONGO_URI: 'mongodb://127.0.0.1:1/other' }, [])).rejects.toThrow(/must start with "sakko"/);
    await expect(seedMain({ ...env, MONGO_URI: 'mongodb://127.0.0.1:1/sakko', NODE_ENV: 'production' }, [])).rejects.toThrow(/--allow-production/);
    await expect(seedMain({ ...env }, [])).rejects.toThrow(/MONGO_URI/);
  });
});

describe('admin users route inventory', () => {
  it('exactly four routes, all behind @Can(manage_users) at class level, none public, and no GET list (PII stays out of query strings)', () => {
    expect(Reflect.getMetadata(CAN_KEY, AdminUsersController)).toBe('manage_users');
    expect(Reflect.getMetadata(PATH_METADATA, AdminUsersController)).toBe('admin/users');
    const proto = AdminUsersController.prototype as unknown as Record<string, unknown>;
    const names = ['GET', 'POST', 'PUT', 'DELETE', 'PATCH'];
    const routes = Object.getOwnPropertyNames(proto)
      .filter((n) => typeof proto[n] === 'function' && Reflect.getMetadata(METHOD_METADATA, proto[n] as object) !== undefined)
      .map((n) => `${names[Reflect.getMetadata(METHOD_METADATA, proto[n] as object) as number]} ${String(Reflect.getMetadata(PATH_METADATA, proto[n] as object))}`);
    expect(routes.sort()).toEqual(['GET :id', 'PATCH :id', 'POST :id/status', 'POST search']);
    for (const n of Object.getOwnPropertyNames(proto)) expect(Reflect.getMetadata(IS_PUBLIC, proto[n] as object)).toBeUndefined();
  });
});
