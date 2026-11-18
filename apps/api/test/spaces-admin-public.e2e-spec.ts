import { createTestApp, TestApp } from './test-app.js';
import { adminLogin, auth } from './helpers.js';
import { approvedUser, clubManagerInput, makeClub, spaceBody } from './space-helpers.js';

describe('spaces: admin moderation and public marketplace', () => {
  let t: TestApp;
  let admin: string;
  let owner: string;
  beforeAll(async () => { t = await createTestApp(); });
  afterAll(async () => { await t.close(); });
  beforeEach(async () => {
    await t.reset();
    admin = (await adminLogin(t)).token;
    owner = (await approvedUser(t, admin, '09121000001', clubManagerInput(t))).token;
    await makeClub(t, owner);
  });

  const create = async (over: Record<string, unknown> = {}) =>
    (await t.http().post('/api/v1/spaces/mine').set(auth(owner)).send(await spaceBody(t, owner, over)).expect(201)).body as { id: string };
  const approve = (id: string) => t.http().post(`/api/v1/admin/spaces/${id}/approve`).set(auth(admin)).expect(200);
  const list = (qs = '') => t.http().get(`/api/v1/spaces${qs}`).expect(200);

  it('approve publishes and notifies the owner; only published is public', async () => {
    const s = await create();
    expect((await list()).body.total).toBe(0);
    await t.http().get(`/api/v1/spaces/${s.id}`).expect(404);
    await approve(s.id);
    const l = await list();
    expect(l.body.total).toBe(1);
    expect(l.body.items[0]).toMatchObject({ id: s.id, name: 'سالن تاتامی A', clubName: 'باشگاه آرین', basePrice: 300000 });
    expect(l.body.items[0].imageUrl).toMatch(/public\/files\//);
    const d = await t.http().get(`/api/v1/spaces/${s.id}`).expect(200);
    expect(d.body.status).toBe('published');
    expect(JSON.stringify(d.body)).not.toMatch(/phone|ownerId|rejectionReason|imageFileIds/);
    const n = await t.http().get('/api/v1/notifications').set(auth(owner)).expect(200);
    expect(JSON.stringify(n.body)).toContain('space_status_changed');
  });

  it('reject needs a reason; the owner sees it; rejected is not public', async () => {
    const s = await create();
    const rej = (body: object) => t.http().post(`/api/v1/admin/spaces/${s.id}/reject`).set(auth(admin)).send(body);
    await rej({}).expect(400);
    await rej({ reason: 'x' }).expect(400);
    await rej({ reason: 'تصاویر واضح نیست' }).expect(200);
    const mine = await t.http().get(`/api/v1/spaces/mine/${s.id}`).set(auth(owner)).expect(200);
    expect(mine.body).toMatchObject({ status: 'rejected', rejectionReason: 'تصاویر واضح نیست' });
    expect((await list()).body.total).toBe(0);
    await t.http().get(`/api/v1/spaces/${s.id}`).expect(404);
  });

  it('inactive spaces disappear; admin can reactivate and edit', async () => {
    const s = await create();
    await approve(s.id);
    await t.http().post(`/api/v1/admin/spaces/${s.id}/active`).set(auth(admin)).send({ active: false }).expect(200);
    expect((await list()).body.total).toBe(0);
    await t.http().post(`/api/v1/admin/spaces/${s.id}/active`).set(auth(admin)).send({ active: true }).expect(200);
    const e = await t.http().patch(`/api/v1/admin/spaces/${s.id}`).set(auth(admin)).send({ description: 'ویرایش مدیر' }).expect(200);
    expect(e.body).toMatchObject({ description: 'ویرایش مدیر', status: 'published' });
  });

  it('admin list filters by status and counts pending; non-admin gets 403', async () => {
    const a = await create();
    await create({ name: 'سالن دوم' });
    await approve(a.id);
    const r = await t.http().get('/api/v1/admin/spaces?status=pending').set(auth(admin)).expect(200);
    expect(r.body).toMatchObject({ total: 1, pendingCount: 1 });
    await t.http().get('/api/v1/admin/spaces').set(auth(owner)).expect(403);
    await t.http().post(`/api/v1/admin/spaces/${a.id}/approve`).set(auth(owner)).expect(403);
    await t.http().get('/api/v1/admin/spaces').expect(401);
  });

  it('writes an audit entry for every admin action', async () => {
    const s = await create();
    await approve(s.id);
    await t.http().post(`/api/v1/admin/spaces/${s.id}/active`).set(auth(admin)).send({ active: false }).expect(200);
    await t.http().post(`/api/v1/admin/spaces/${s.id}/active`).set(auth(admin)).send({ active: true }).expect(200);
    await t.http().patch(`/api/v1/admin/spaces/${s.id}`).set(auth(admin)).send({ capacity: 22 }).expect(200);
    const s2 = await create({ name: 'سالن رد' });
    await t.http().post(`/api/v1/admin/spaces/${s2.id}/reject`).set(auth(admin)).send({ reason: 'ناقص است' }).expect(200);
    const rows = await t.mongo.collection('audit_logs').find({ entity: 'space' }).toArray();
    expect(rows.map((r) => r.action).sort()).toEqual(['space.activate', 'space.approve', 'space.deactivate', 'space.edit', 'space.reject']);
  });

  it('search: regex metacharacters are safe; filters and pagination work', async () => {
    const a = await create({ name: 'سالن الف', basePrice: 100000, sportId: 'taekwondo', schedule: [{ day: 2, start: '08:00', end: '10:00' }] });
    const b = await create({ name: 'زمین ب', basePrice: 400000, pricingType: 'session', cityId: 'fars-shiraz', schedule: [{ day: 5, start: '08:00', end: '10:00' }] });
    const c = await create({ name: 'سالن ج', basePrice: 250000 });
    for (const s of [a, b, c]) await approve(s.id);
    for (const q of ['(', '[', '.*', '\\']) {
      const r = await list(`?q=${encodeURIComponent(q)}`);
      expect(r.body.total).toBe(0);
    }
    expect((await list('?q=' + encodeURIComponent('الف'))).body.total).toBe(1);
    expect((await list('?minPrice=200000&maxPrice=300000')).body.items.map((i: { id: string }) => i.id)).toEqual([c.id]);
    expect((await list('?pricingType=session')).body.total).toBe(1);
    expect((await list('?day=5')).body.items[0].id).toBe(b.id);
    expect((await list('?sportId=nope')).body.total).toBe(0);
    const p = await list('?pageSize=2&page=2');
    expect(p.body).toMatchObject({ total: 3, page: 2, pageSize: 2 });
    expect(p.body.items).toHaveLength(1);
    await t.http().get('/api/v1/spaces?pageSize=100').expect(400);
  });
});
