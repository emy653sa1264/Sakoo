import { Logger } from '@nestjs/common';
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
});
