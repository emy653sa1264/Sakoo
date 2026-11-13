import { resolve } from 'node:path';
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
});
