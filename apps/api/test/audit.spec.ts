import { Logger } from '@nestjs/common';
import { Types } from 'mongoose';
import { AuditLogSchema } from '../src/audit/audit-log.schema';
import { AuditService } from '../src/audit/audit.service';

const base = { actorId: 'a1', actorRole: 'admin', action: 'x.y', targetType: 'user', targetId: 't1' };

function fakeModel() {
  const created: Record<string, unknown>[] = [];
  const model = {
    created,
    create: jest.fn(async (d: Record<string, unknown>) => {
      created.push(d);
      return d;
    }),
    find: jest.fn(),
  };
  return model;
}

describe('AuditService', () => {
  it('stores the entry', async () => {
    const m = fakeModel();
    await new AuditService(m as never).record({ ...base, meta: { a: 1 }, ip: '1.2.3.4' });
    expect(m.created[0]).toMatchObject({ ...base, meta: { a: 1 }, ip: '1.2.3.4' });
  });

  it('redacts sensitive keys, nested and in arrays, case-insensitively', async () => {
    const m = fakeModel();
    await new AuditService(m as never).record({
      ...base,
      meta: {
        password: 'x',
        Authorization: 'Bearer z',
        ok: 'keep',
        deep: { newPassword: 'p', list: [{ otpCode: '1' }, { fine: 1 }, 'str'] },
        nationalId: '123',
        national_id: '123',
        cookie: 'c',
        refreshToken: 't',
        clientSecret: 's',
      },
    });
    expect(m.created[0].meta).toEqual({
      password: '[REDACTED]',
      Authorization: '[REDACTED]',
      ok: 'keep',
      deep: { newPassword: '[REDACTED]', list: [{ otpCode: '[REDACTED]' }, { fine: 1 }, 'str'] },
      nationalId: '[REDACTED]',
      national_id: '[REDACTED]',
      cookie: '[REDACTED]',
      refreshToken: '[REDACTED]',
      clientSecret: '[REDACTED]',
    });
  });

  it('replaces oversized meta with {truncated:true}', async () => {
    const m = fakeModel();
    await new AuditService(m as never).record({ ...base, meta: { big: 'a'.repeat(9000) } });
    expect(m.created[0].meta).toEqual({ truncated: true });
  });

  it('never throws and logs only the error class name', async () => {
    const m = fakeModel();
    class BoomError extends Error {}
    m.create.mockRejectedValueOnce(new BoomError('secret-detail'));
    const warn = jest.spyOn(Logger.prototype, 'error').mockImplementation();
    await expect(new AuditService(m as never).record({ ...base })).resolves.toBeUndefined();
    expect(warn).toHaveBeenCalledTimes(1);
    expect(JSON.stringify(warn.mock.calls)).toContain('BoomError');
    expect(JSON.stringify(warn.mock.calls)).not.toContain('secret-detail');
    warn.mockRestore();
  });

  it('public surface is only record and list', () => {
    const names = Object.getOwnPropertyNames(AuditService.prototype).filter((n) => n !== 'constructor');
    expect(names.sort()).toEqual(['list', 'record']);
  });

  it('list caps page size at 100', async () => {
    const chain = { sort: jest.fn().mockReturnThis(), skip: jest.fn().mockReturnThis(), limit: jest.fn().mockReturnThis(), lean: jest.fn().mockResolvedValue([]) };
    const m = fakeModel();
    m.find.mockReturnValue(chain);
    await new AuditService(m as never).list({ targetType: 'user' }, { page: 2, pageSize: 500 });
    expect(chain.limit).toHaveBeenCalledWith(100);
    expect(chain.skip).toHaveBeenCalledWith(100);
  });

  const metaOf = async (meta: Record<string, unknown>) => {
    const m = fakeModel();
    await new AuditService(m as never).record({ ...base, meta });
    return m.created[0];
  };

  it('keeps the entry on circular meta', async () => {
    const o: Record<string, unknown> = { a: 1 };
    o.self = o;
    expect((await metaOf(o)).meta).toEqual({ a: 1, self: '[Circular]' });
  });

  it('truncates a depth-40 object but still writes', async () => {
    let o: Record<string, unknown> = { leaf: 1 };
    for (let i = 0; i < 40; i++) o = { n: o };
    const doc = await metaOf(o);
    expect(JSON.stringify(doc.meta)).toContain('[Truncated]');
  });

  it('DAG with shared children finishes fast', async () => {
    let o: Record<string, unknown> = { leaf: 1 };
    for (let i = 0; i < 40; i++) o = { a: o, b: o };
    const t = Date.now();
    const doc = await metaOf(o);
    expect(Date.now() - t).toBeLessThan(200);
    expect(doc.meta).toBeDefined();
  });

  it('handles Buffer/Map/Set/Error/Date/ObjectId values', async () => {
    const id = new Types.ObjectId();
    const doc = await metaOf({ b: Buffer.from('x'), m: new Map([[1, 2]]), s: new Set([1]), e: new Error('boom'), d: new Date(0), id });
    expect(doc.meta).toEqual({ b: '[Buffer]', m: '[Map]', s: '[Set]', e: '[Error]', d: '1970-01-01T00:00:00.000Z', id: id.toString() });
  });

  it('keeps a __proto__ key as an own property without touching prototypes', async () => {
    const meta = (await metaOf(JSON.parse('{"__proto__":{"x":1}}'))).meta as object;
    expect(Object.getPrototypeOf(meta)).toBe(Object.prototype);
    expect(Object.keys(meta)).toEqual(['__proto__']);
    expect((Object.prototype as Record<string, unknown>).x).toBeUndefined();
  });

  it('redacts pin when any key segment is pin, not as a substring', async () => {
    const yes = ['PINCode', 'userPIN', 'x-pin', 'pin2', 'pin_2', 'PIN2fa', 'userPin', 'pinCode', 'pin_code', 'transactionPin', 'PIN'];
    const no = ['mapping', 'shipping', 'spinner', 'pinned', 'typing', 'pinterest'];
    const doc = await metaOf(Object.fromEntries([...yes, ...no].map((k) => [k, 'v'])));
    expect(doc.meta).toEqual(Object.fromEntries([...yes.map((k) => [k, '[REDACTED]']), ...no.map((k) => [k, 'v'])]));
  });

  it('write timeout: a never-resolving create does not hang or throw, logs class name only', async () => {
    jest.useFakeTimers();
    const err = jest.spyOn(Logger.prototype, 'error').mockImplementation();
    try {
      const m = fakeModel();
      m.create.mockReturnValue(new Promise(() => undefined));
      const p = new AuditService(m as never).record({ ...base });
      await jest.advanceTimersByTimeAsync(2000);
      await expect(p).resolves.toBeUndefined();
      expect(err).toHaveBeenCalledTimes(1);
      expect(String(err.mock.calls[0][0])).toBe('audit write failed: AuditTimeoutError');
    } finally {
      err.mockRestore();
      jest.useRealTimers();
    }
  });

  it('null-prototype targetId is stored as [invalid] and the row is kept', async () => {
    const m = fakeModel();
    await new AuditService(m as never).record({ ...base, targetId: Object.create(null) as never });
    expect(m.created[0].targetId).toBe('[invalid]');
  });

  it('stores numeric targetId as string, rejects bad ones', async () => {
    const m = fakeModel();
    const svc = new AuditService(m as never);
    await svc.record({ ...base, targetId: 12345 as never });
    await svc.record({ ...base, targetId: {} as never });
    expect(m.created[0].targetId).toBe('12345');
    expect(m.created[1].targetId).toBe('[invalid]');
  });

  it('list caps page at 1,000,000', async () => {
    const chain = { sort: jest.fn().mockReturnThis(), skip: jest.fn().mockReturnThis(), limit: jest.fn().mockReturnThis(), lean: jest.fn().mockResolvedValue([]) };
    const m = fakeModel();
    m.find.mockReturnValue(chain);
    await new AuditService(m as never).list({}, { page: 1e12, pageSize: 10 });
    expect(chain.skip).toHaveBeenCalledWith(999_999 * 10);
  });

  it('timestamps are createdAt only', () => {
    expect(AuditLogSchema.get('timestamps')).toEqual({ createdAt: true, updatedAt: false });
  });

  it('caps keys and array length', async () => {
    const big = Object.fromEntries(Array.from({ length: 80 }, (_, i) => [`k${i}`, i]));
    const doc = await metaOf({ big, arr: Array.from({ length: 80 }, (_, i) => i) });
    const meta = doc.meta as { big: Record<string, unknown>; arr: unknown[] };
    expect(Object.keys(meta.big)).toHaveLength(51);
    expect(meta.arr).toHaveLength(51);
    expect(meta.arr[50]).toBe('[Truncated]');
  });

  it('meta exactly at the cap is kept, 1 byte over is truncated', async () => {
    expect((await metaOf({ k: 'a'.repeat(8184) })).meta).toEqual({ k: 'a'.repeat(8184) });
    expect((await metaOf({ k: 'a'.repeat(8185) })).meta).toEqual({ truncated: true });
  });

  it('booleans pass through even under sensitive keys; extra keys are redacted', async () => {
    const doc = await metaOf({ passwordChanged: true, pin: '1', apiKey: 'k', sessionId: 's', nationalCode: 'n', jwt: 'j', cvv: '1', pwd: 'p', passwd: 'p' });
    expect(doc.meta).toEqual({
      passwordChanged: true, pin: '[REDACTED]', apiKey: '[REDACTED]', sessionId: '[REDACTED]',
      nationalCode: '[REDACTED]', jwt: '[REDACTED]', cvv: '[REDACTED]', pwd: '[REDACTED]', passwd: '[REDACTED]',
    });
  });

  it('caps string fields and validates targetId', async () => {
    const m = fakeModel();
    const svc = new AuditService(m as never);
    await svc.record({ ...base, action: 'a'.repeat(300), ip: 'i'.repeat(300), targetId: 'free form text!' });
    expect((m.created[0].action as string).length).toBe(128);
    expect((m.created[0].ip as string).length).toBe(128);
    expect(m.created[0].targetId).toBe('[invalid]');
  });

  it('list forwards only known string filters', async () => {
    const chain = { sort: jest.fn().mockReturnThis(), skip: jest.fn().mockReturnThis(), limit: jest.fn().mockReturnThis(), lean: jest.fn().mockResolvedValue([]) };
    const m = fakeModel();
    m.find.mockReturnValue(chain);
    await new AuditService(m as never).list({ $where: 'x', actorId: { $ne: 'a' }, targetType: 'user' } as never, { page: 1, pageSize: 10 });
    expect(m.find).toHaveBeenCalledWith({ targetType: 'user' });
    expect(chain.sort).toHaveBeenCalledWith({ createdAt: -1, _id: -1 });
  });

  it.each([Infinity, NaN, -5])('list coerces page=%p', async (p) => {
    const chain = { sort: jest.fn().mockReturnThis(), skip: jest.fn().mockReturnThis(), limit: jest.fn().mockReturnThis(), lean: jest.fn().mockResolvedValue([]) };
    const m = fakeModel();
    m.find.mockReturnValue(chain);
    await new AuditService(m as never).list({}, { page: p, pageSize: p });
    expect(chain.skip.mock.calls[0][0]).toBeGreaterThanOrEqual(0);
    expect(Number.isFinite(chain.skip.mock.calls[0][0])).toBe(true);
    expect(chain.limit.mock.calls[0][0]).toBeLessThanOrEqual(100);
    expect(chain.limit.mock.calls[0][0]).toBeGreaterThanOrEqual(1);
  });

  it('schema has exactly the planned indexes', () => {
    expect(AuditLogSchema.indexes().map(([k]) => k)).toEqual([
      { createdAt: -1 },
      { targetType: 1, targetId: 1 },
      { actorId: 1, createdAt: -1 },
    ]);
  });
});
