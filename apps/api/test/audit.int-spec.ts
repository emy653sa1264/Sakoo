import { resolve } from 'node:path';
import { Logger } from '@nestjs/common';
import mongoose, { Connection } from 'mongoose';
import { AuditService } from '../src/audit/audit.service';
import { AuditLog, AuditLogSchema } from '../src/audit/audit-log.schema';

try {
  process.loadEnvFile(resolve(__dirname, '../../../.env'));
} catch {
  // rely on process environment
}

describe('AuditService (real Mongo)', () => {
  let conn: Connection;
  let svc: AuditService;

  beforeAll(async () => {
    const uri = (process.env.MONGO_URI ?? 'mongodb://localhost:27017/sakko').replace(/\/[^/?]*\?/, `/itest_audit_${process.pid}?`);
    conn = await mongoose.createConnection(uri, {
      serverSelectionTimeoutMS: 3000,
      // jest's CJS sandbox cannot run the driver's dynamic import('os'), which blanks the handshake metadata
      runtimeAdapters: { os: require('node:os') },
    }).asPromise();
    svc = new AuditService(conn.model(AuditLog.name, AuditLogSchema) as never);
  });
  afterAll(async () => {
    await conn.dropDatabase();
    await conn.close();
  });

  it('inserted docs are queryable by target, with createdAt and redaction', async () => {
    await svc.record({ actorId: 'a', actorRole: 'admin', action: 'u.update', targetType: 'user', targetId: 'u1', meta: { password: 'x', k: 1 }, ip: '::1' });
    await svc.record({ actorId: null, actorRole: null, action: 'u.view', targetType: 'user', targetId: 'u2' });
    const rows = await svc.list({ targetType: 'user', targetId: 'u1' }, { page: 1, pageSize: 10 });
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ action: 'u.update', meta: { password: '[REDACTED]', k: 1 }, ip: '::1' });
    expect(rows[0].createdAt).toBeInstanceOf(Date);
    expect(conn.model(AuditLog.name).collection.collectionName).toBe('audit_logs');
  });

  it('record() resolves quickly and logs only the class name when Mongo is down', async () => {
    const down = await mongoose.createConnection('mongodb://localhost:1/x', {
      serverSelectionTimeoutMS: 500,
      runtimeAdapters: { os: require('node:os') },
    }).asPromise().catch(() => null);
    const c = down ?? mongoose.createConnection('mongodb://localhost:1/x', { serverSelectionTimeoutMS: 500, runtimeAdapters: { os: require('node:os') } });
    c.asPromise().catch(() => undefined);
    const err = jest.spyOn(Logger.prototype, 'error').mockImplementation();
    const t = Date.now();
    await expect(new AuditService(c.model(AuditLog.name, AuditLogSchema) as never).record({ actorId: 'a', actorRole: null, action: 'x', targetType: 'user', targetId: 'u' })).resolves.toBeUndefined();
    expect(Date.now() - t).toBeLessThan(3000);
    expect(err).toHaveBeenCalledTimes(1);
    expect(String(err.mock.calls[0][0])).toMatch(/^audit write failed: \w+Error$/);
    err.mockRestore();
    await c.close().catch(() => undefined);
  });
});
