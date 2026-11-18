import { createTestApp, TestApp } from './test-app.js';
import { adminLogin, auth } from './helpers.js';
import { API, FIXED_CLASSES, World, compBody, oid, otherCoach, publish, userWithRole, world } from './competition-helpers.js';

describe('competitions: organizer lifecycle, approval, permissions', () => {
  let t: TestApp;
  let w: World;
  let coach: string;
  beforeAll(async () => { t = await createTestApp(); });
  afterAll(async () => { await t.close(); });
  beforeEach(async () => {
    await t.reset();
    w = await world(t, (await adminLogin(t)).token);
    coach = await otherCoach(w);
  });

  const create = (token: string, over: Record<string, unknown> = {}) => t.http().post(`${API}/competitions/manage`).set(auth(token)).send(compBody(over));

  it('rejects anonymous callers and roles that cannot organize', async () => {
    await t.http().post(`${API}/competitions/manage`).send(compBody()).expect(401);
    const student = await userWithRole(t, '09125550001', 'student');
    const parent = await userWithRole(t, '09125550002', 'parent');
    for (const u of [student, parent]) {
      await t.http().post(`${API}/competitions/manage`).set(auth(u.token)).send(compBody()).expect(403);
      await t.http().get(`${API}/competitions/manage`).set(auth(u.token)).expect(403);
    }
    // admin queue is for the super admin only
    await t.http().get(`${API}/admin/competitions`).set(auth(w.manager)).expect(403);
    await t.http().get(`${API}/admin/competitions`).set(auth(student.token)).expect(403);
    await t.http().post(`${API}/admin/competitions/x/approve`).set(auth(w.manager)).expect(403);
  });

  it('creates a draft, validates input and keeps another owner out (404)', async () => {
    const c = (await create(w.manager).expect(201)).body;
    expect(c).toMatchObject({ status: 'draft', capacity: 10, registeredCount: 0, organizerName: expect.any(String), rules: { weightModel: 'fixed', format: 'auto', weighInRequired: true } });
    expect(c.ageGroups).toHaveLength(4);

    await create(w.manager, { title: 'x' }).expect(400);
    await create(w.manager, { extra: 1 }).expect(400);
    await create(w.manager, { sportId: 'nope' }).expect(400);
    await create(w.manager, { registrationDeadline: new Date(Date.now() + 40 * 86_400_000).toISOString() }).expect(400);
    await create(w.manager, { weightClasses: [...FIXED_CLASSES, { key: 'dup', name: 'تکراری', gender: 'any', ageGroup: 'any', maxWeight: 50 }] }).expect(400);

    // owner B cannot see or touch owner A's competition
    await t.http().get(`${API}/competitions/manage/${c.id}`).set(auth(coach)).expect(404);
    await t.http().patch(`${API}/competitions/manage/${c.id}`).set(auth(coach)).send({ title: 'عنوان هک‌شده' }).expect(404);
    await t.http().post(`${API}/competitions/manage/${c.id}/submit`).set(auth(coach)).expect(404);
    await t.http().post(`${API}/competitions/manage/${c.id}/referees`).set(auth(coach)).send({ mobile: '09120000000' }).expect(404);
    await t.http().post(`${API}/competitions/manage/${c.id}/brackets/generate`).set(auth(coach)).expect(404);
    await t.http().get(`${API}/competitions/manage/${c.id}/registrations`).set(auth(coach)).expect(404);
    await t.http().post(`${API}/competitions/manage/${c.id}/cancel`).set(auth(coach)).send({ reason: 'تست تست' }).expect(404);
    const mine = (await t.http().get(`${API}/competitions/manage`).set(auth(coach)).expect(200)).body;
    expect(mine.items).toHaveLength(0);
    expect((await t.http().get(`${API}/competitions/manage`).set(auth(w.manager)).expect(200)).body.items).toHaveLength(1);
    // the super admin can act on any
    await t.http().get(`${API}/competitions/manage/${c.id}`).set(auth(w.admin)).expect(200);
  });

  it('drafts are invisible to the public; approval publishes; reject returns to editing', async () => {
    const c = (await create(w.manager).expect(201)).body;
    await t.http().get(`${API}/competitions/${c.id}`).expect(404);
    expect((await t.http().get(`${API}/competitions`).expect(200)).body.items).toHaveLength(0);

    await t.http().post(`${API}/admin/competitions/${c.id}/approve`).set(auth(w.admin)).expect(409); // not submitted
    await t.http().post(`${API}/competitions/manage/${c.id}/submit`).set(auth(w.manager)).expect(200);
    await t.http().patch(`${API}/competitions/manage/${c.id}`).set(auth(w.manager)).send({ title: 'تغییر در انتظار' }).expect(409);
    const queue = (await t.http().get(`${API}/admin/competitions?status=pending_approval`).set(auth(w.admin)).expect(200)).body;
    expect(queue.items.map((x: { id: string }) => x.id)).toEqual([c.id]);

    await t.http().post(`${API}/admin/competitions/${c.id}/reject`).set(auth(w.admin)).send({ reason: 'x' }).expect(400);
    await t.http().post(`${API}/admin/competitions/${c.id}/reject`).set(auth(w.admin)).send({ reason: 'پوستر نامناسب است' }).expect(200);
    const rejected = (await t.http().get(`${API}/competitions/manage/${c.id}`).set(auth(w.manager)).expect(200)).body;
    expect(rejected).toMatchObject({ status: 'rejected', rejectionReason: 'پوستر نامناسب است' });

    await t.http().patch(`${API}/competitions/manage/${c.id}`).set(auth(w.manager)).send({ title: 'جام اصلاح‌شده', fee: 200000 }).expect(200);
    await t.http().post(`${API}/competitions/manage/${c.id}/submit`).set(auth(w.manager)).expect(200);
    const ok = (await t.http().post(`${API}/admin/competitions/${c.id}/approve`).set(auth(w.admin)).expect(200)).body;
    expect(ok).toMatchObject({ status: 'registration_open', title: 'جام اصلاح‌شده', fee: 200000 });
    expect(ok.rejectionReason).toBeUndefined();

    const pub = (await t.http().get(`${API}/competitions/${c.id}`).expect(200)).body;
    expect(pub).toMatchObject({ id: c.id, registrationOpen: true, status: 'registration_open' });
    expect(pub.ownerId).toBeUndefined();
    const list = (await t.http().get(`${API}/competitions?open=true&sportId=taekwondo`).expect(200)).body;
    expect(list.items.map((x: { id: string }) => x.id)).toEqual([c.id]);
    expect((await t.http().get(`${API}/competitions?q=${encodeURIComponent('اصلاح')}`).expect(200)).body.total).toBe(1);
    expect((await t.http().get(`${API}/competitions?cityId=other`).expect(200)).body.total).toBe(0);
    // an approved deadline cannot already be in the past
    const late = (await create(w.manager).expect(201)).body;
    await t.http().post(`${API}/competitions/manage/${late.id}/submit`).set(auth(w.manager)).expect(200);
    await t.mongo.collection('competitions').updateOne({ _id: oid(late.id) }, { $set: { registrationDeadline: new Date(Date.now() - 1000) } });
    await t.http().post(`${API}/admin/competitions/${late.id}/approve`).set(auth(w.admin)).expect(409);
  });

  it('after publishing only a few fields can change; capacity cannot drop below the registered count', async () => {
    const id = await publish(w);
    const patch = (body: Record<string, unknown>) => t.http().patch(`${API}/competitions/manage/${id}`).set(auth(w.manager)).send(body);
    await patch({ description: 'توضیح جدید', venue: 'سالن ۲' }).expect(200);
    await patch({ fee: 1 }).expect(409);
    await patch({ eventDate: '2030-01-01' }).expect(409);
    await patch({ weightClasses: [] }).expect(409);
    await patch({ rules: { weightModel: 'range' } }).expect(409);
    await patch({ rules: { tieBreakers: ['wins', 'points'], autoPublishResults: false } }).expect(200);
    await patch({ capacity: 2 }).expect(200).then((r) => expect(r.body.capacity).toBe(2));
    await t.mongo.collection('competitions').updateOne({}, { $set: { registeredCount: 1 } });
    await patch({ capacity: 5 }).expect(200);
    await t.mongo.collection('competitions').updateOne({}, { $set: { registeredCount: 4 } });
    await patch({ capacity: 3 }).expect(409);
    const row = await t.mongo.collection('competitions').findOne({});
    expect(row!.rules.tieBreakers).toEqual(['wins', 'points']);
    expect(row!.description).toBe('توضیح جدید');
  });

  it('close-registration, start and finish need the right status; every admin/organizer step is audited', async () => {
    const id = await publish(w);
    const post = (path: string, body?: Record<string, unknown>) => t.http().post(`${API}/competitions/manage/${id}/${path}`).set(auth(w.manager)).send(body ?? {});
    await post('start').expect(409);
    await post('finish').expect(409);
    await post('close-registration').expect(200);
    await post('close-registration').expect(409);
    await post('start').expect(409); // no brackets yet
    const audit = (await t.http().get(`${API}/competitions/manage/${id}/audit`).set(auth(w.manager)).expect(200)).body as { action: string }[];
    expect(audit.map((a) => a.action)).toEqual(expect.arrayContaining(['competition.create', 'competition.submit', 'competition.approve', 'competition.close_registration']));
    // another owner cannot read the audit trail
    await t.http().get(`${API}/competitions/manage/${id}/audit`).set(auth(coach)).expect(404);
  });

  it('cancelling an unpublished competition needs no refunds; it can only be cancelled once', async () => {
    const c = (await create(w.manager).expect(201)).body;
    const r = await t.http().post(`${API}/competitions/manage/${c.id}/cancel`).set(auth(w.manager)).send({ reason: 'برگزار نمی‌شود' }).expect(200);
    expect(r.body.status).toBe('cancelled');
    await t.http().post(`${API}/competitions/manage/${c.id}/cancel`).set(auth(w.manager)).send({ reason: 'برگزار نمی‌شود' }).expect(409);
  });
});
