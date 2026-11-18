import { createTestApp, TestApp } from './test-app.js';
import { adminLogin, auth, newUser } from './helpers.js';
import { AuditService } from '../src/audit/audit.service.js';

describe('audit log', () => {
  let t: TestApp;
  let admin: string;
  beforeAll(async () => {
    t = await createTestApp();
  });
  afterAll(async () => {
    await t.close();
  });
  beforeEach(async () => {
    await t.reset();
    admin = (await adminLogin(t)).token;
  });

  const patch = (body: unknown, token = admin) => t.http().patch('/api/v1/admin/settings').set(auth(token)).send(body as object);
  const logs = (qs = '', token = admin) => t.http().get(`/api/v1/admin/audit-logs${qs}`).set(auth(token));

  it('records changed settings keys with before/after', async () => {
    await patch({ spaces: { commissionPercent: 12, holdMinutes: 15 } }).expect(200);
    const r = await logs('?entity=settings').expect(200);
    expect(r.body).toHaveLength(1);
    expect(r.body[0]).toMatchObject({ action: 'settings.update', entity: 'settings', actorRole: 'super_admin' });
    expect(r.body[0].changes['spaces.commissionPercent']).toEqual({ before: 10, after: 12 });
    expect(Object.keys(r.body[0].changes)).toEqual(['spaces.commissionPercent']);
    expect(r.body[0].actorId).toBeTruthy();
    const byActor = await logs(`?actorId=${r.body[0].actorId}`).expect(200);
    expect(byActor.body).toHaveLength(1);
  });

  it('writes nothing for a rejected patch', async () => {
    await patch({ spaces: { commissionPercent: 51 } }).expect(400);
    expect((await logs('?entity=settings').expect(200)).body).toHaveLength(0);
  });

  it('is super-admin only', async () => {
    const user = await newUser(t, '09120000888');
    await logs('', user).expect(403);
    await t.http().get('/api/v1/admin/audit-logs').expect(401);
  });

  it('clamps limit to 200', async () => {
    const svc = t.app.get(AuditService);
    await Promise.all(Array.from({ length: 205 }, (_, i) => svc.record({ actorId: null, actorRole: 'system', action: 'x', entity: 'bulk', entityId: String(i) })));
    expect((await logs('?entity=bulk&limit=500').expect(200)).body).toHaveLength(200);
    expect((await logs('?entity=bulk').expect(200)).body).toHaveLength(50);
  });
});
