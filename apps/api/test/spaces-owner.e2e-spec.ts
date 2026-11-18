import { createTestApp, TestApp } from './test-app.js';
import { adminLogin, auth, newUser, uploadFile } from './helpers.js';
import { approvedUser, clubManagerInput, coachRegistration, makeClub, spaceBody } from './space-helpers.js';

describe('spaces: owner API', () => {
  let t: TestApp;
  let admin: string;
  let manager: string;
  let coach: string;
  beforeAll(async () => { t = await createTestApp(); });
  afterAll(async () => { await t.close(); });
  beforeEach(async () => {
    await t.reset();
    admin = (await adminLogin(t)).token;
    manager = (await approvedUser(t, admin, '09121000001', clubManagerInput(t))).token;
    await makeClub(t, manager);
    coach = (await approvedUser(t, admin, '09121000002', coachRegistration(t))).token;
  });

  const post = (tk: string, body: object) => t.http().post('/api/v1/spaces/mine').set(auth(tk)).send(body);
  const publish = async (id: string) => t.http().post(`/api/v1/admin/spaces/${id}/approve`).set(auth(admin)).expect(200);

  it('club manager and coach create pending spaces', async () => {
    const a = await post(manager, await spaceBody(t, manager)).expect(201);
    expect(a.body).toMatchObject({ status: 'pending', ownerKind: 'club', clubName: 'باشگاه آرین' });
    const b = await post(coach, await spaceBody(t, coach)).expect(201);
    expect(b.body).toMatchObject({ status: 'pending', ownerKind: 'coach' });
    const mine = await t.http().get('/api/v1/spaces/mine').set(auth(manager)).expect(200);
    expect(mine.body).toHaveLength(1);
  });

  it('another owner cannot read or edit it (404)', async () => {
    const a = await post(manager, await spaceBody(t, manager)).expect(201);
    await t.http().get(`/api/v1/spaces/mine/${a.body.id}`).set(auth(coach)).expect(404);
    await t.http().patch(`/api/v1/spaces/mine/${a.body.id}`).set(auth(coach)).send({ capacity: 3 }).expect(404);
    await t.http().get(`/api/v1/spaces/mine/${a.body.id}`).set(auth(manager)).expect(200);
  });

  it('validates schedule, price, capacity and images', async () => {
    const ok = await spaceBody(t, manager);
    await post(manager, { ...ok, schedule: [{ day: 0, start: '10:00', end: '09:00' }] }).expect(400);
    await post(manager, { ...ok, schedule: [{ day: 0, start: '08:00', end: '10:00' }, { day: 0, start: '09:00', end: '11:00' }] }).expect(400);
    await post(manager, { ...ok, schedule: [{ day: 8, start: '08:00', end: '10:00' }] }).expect(400);
    await post(manager, { ...ok, basePrice: 0 }).expect(400);
    await post(manager, { ...ok, capacity: 0 }).expect(400);
    const foreign = await uploadFile(t, coach, 'photo');
    const r = await post(manager, { ...ok, imageFileIds: [foreign] }).expect(400);
    expect(r.body.code).toBe('FILE_NOT_OWNED');
    const doc = await uploadFile(t, manager, 'document');
    await post(manager, { ...ok, imageFileIds: [doc] }).expect(400);
  });

  it('rejects non-owner roles', async () => {
    const student = await newUser(t, '09129990001');
    await post(student, await spaceBody(t, student)).expect(403);
  });

  it('editing published: description -> pending, basePrice -> stays published', async () => {
    const a = await post(manager, await spaceBody(t, manager)).expect(201);
    await publish(a.body.id);
    const p = await t.http().patch(`/api/v1/spaces/mine/${a.body.id}`).set(auth(manager)).send({ basePrice: 350000, capacity: 20 }).expect(200);
    expect(p.body).toMatchObject({ status: 'published', basePrice: 350000, capacity: 20 });
    const d = await t.http().patch(`/api/v1/spaces/mine/${a.body.id}`).set(auth(manager)).send({ description: 'متن جدید' }).expect(200);
    expect(d.body.status).toBe('pending');
  });

  it('setActive toggles published/inactive and 409s on pending', async () => {
    const a = await post(manager, await spaceBody(t, manager)).expect(201);
    const act = (active: boolean) => t.http().post(`/api/v1/spaces/mine/${a.body.id}/active`).set(auth(manager)).send({ active });
    expect((await act(true).expect(409)).body.code).toBe('SPACE_STATE_CONFLICT');
    await publish(a.body.id);
    expect((await act(false).expect(200)).body.status).toBe('inactive');
    expect((await act(true).expect(200)).body.status).toBe('published');
  });
});
