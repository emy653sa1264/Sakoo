import { createTestApp, TestApp } from './test-app.js';
import { adminLogin, auth, newUser } from './helpers.js';
import { approvedUser, clubManagerInput, coachRegistration, makeClub } from './space-helpers.js';
import { inHours, nextDate, publishedSpace } from './offers-helpers.js';

describe('offers: owner API', () => {
  let t: TestApp;
  let admin: string;
  let manager: string;
  let coach: string;
  let spaceId: string;
  const date = nextDate(0);
  beforeAll(async () => { t = await createTestApp(); });
  afterAll(async () => { await t.close(); });
  beforeEach(async () => {
    await t.reset();
    admin = (await adminLogin(t)).token;
    manager = (await approvedUser(t, admin, '09121000001', clubManagerInput(t))).token;
    await makeClub(t, manager);
    coach = (await approvedUser(t, admin, '09121000002', coachRegistration(t))).token;
    spaceId = await publishedSpace(t, manager, admin);
  });

  const body = (over: Record<string, unknown> = {}) => ({ spaceId, date, start: '08:00', units: 1, discountPercent: 30, expiresAt: inHours(24), ...over });
  const post = (tk: string, b: object) => t.http().post('/api/v1/offers/mine').set(auth(tk)).send(b);

  it('creates an offer with server-computed prices (300000 @30%)', async () => {
    const r = await post(manager, body({ description: 'ویژه' })).expect(201);
    expect(r.body).toMatchObject({ spaceId, date, start: '08:00', end: '09:00', units: 1, originalPrice: 300000, discountPercent: 30, discountAmount: 90000, finalPrice: 210000, status: 'active', description: 'ویژه' });
    const two = await post(manager, body({ start: '10:00', units: 2 })).expect(201);
    expect(two.body).toMatchObject({ end: '12:00', originalPrice: 600000, finalPrice: 420000 });
    const list = await t.http().get('/api/v1/offers/mine').set(auth(manager)).expect(200);
    expect(list.body).toHaveLength(2);
  });

  it('rejects bad percents (0, 91, 100, negative, fractional)', async () => {
    for (const p of [0, 91, 100, -5, 12.5]) await post(manager, body({ discountPercent: p })).expect(400);
    await post(manager, body({ discountPercent: 90 })).expect(201);
  });

  it('the client cannot set the original price', async () => {
    await post(manager, body({ originalPrice: 1 })).expect(400);
    await post(manager, body({ finalPrice: 1 })).expect(400);
  });

  it('rejects slots outside the schedule, past slots and bad expiry', async () => {
    await post(manager, body({ start: '07:00' })).expect(400);
    await post(manager, body({ start: '11:00', units: 2 })).expect(400);
    await post(manager, body({ date: nextDate(1) })).expect(400);
    await post(manager, body({ date: '2020-01-04' })).expect(400);
    await post(manager, body({ expiresAt: inHours(-1) })).expect(400);
    await post(manager, body({ expiresAt: new Date(Date.parse(`${date}T12:00:00Z`)).toISOString() })).expect(400);
    await post(manager, body({ units: 5 })).expect(400);
  });

  it('409 on duplicate or overlapping range; adjacent is fine', async () => {
    await post(manager, body({ start: '08:00', units: 2 })).expect(201);
    expect((await post(manager, body({ start: '08:00', units: 2 })).expect(409)).body.code).toBe('OFFER_EXISTS');
    await post(manager, body({ start: '09:00' })).expect(409);
    await post(manager, body({ start: '10:00' })).expect(201);
  });

  it('only on an own, published space', async () => {
    await post(coach, body()).expect(404);
    await t.http().post(`/api/v1/spaces/mine/${spaceId}/active`).set(auth(manager)).send({ active: false }).expect(200);
    await post(manager, body()).expect(409);
  });

  it('owner A cannot touch owner B offers (404)', async () => {
    const id = (await post(manager, body()).expect(201)).body.id;
    await t.http().patch(`/api/v1/offers/mine/${id}`).set(auth(coach)).send({ discountPercent: 10 }).expect(404);
    await t.http().post(`/api/v1/offers/mine/${id}/pause`).set(auth(coach)).expect(404);
    await t.http().post(`/api/v1/offers/mine/${id}/activate`).set(auth(coach)).expect(404);
    expect((await t.http().get('/api/v1/offers/mine').set(auth(coach)).expect(200)).body).toHaveLength(0);
  });

  it('patches percent/expiry/description and recomputes prices', async () => {
    const id = (await post(manager, body()).expect(201)).body.id;
    const r = await t.http().patch(`/api/v1/offers/mine/${id}`).set(auth(manager)).send({ discountPercent: 50, description: 'نیم‌قیمت' }).expect(200);
    expect(r.body).toMatchObject({ discountPercent: 50, discountAmount: 150000, finalPrice: 150000, description: 'نیم‌قیمت' });
    await t.http().patch(`/api/v1/offers/mine/${id}`).set(auth(manager)).send({ discountPercent: 95 }).expect(400);
    await t.http().patch(`/api/v1/offers/mine/${id}`).set(auth(manager)).send({ expiresAt: inHours(-2) }).expect(400);
    await t.http().patch(`/api/v1/offers/mine/${id}`).set(auth(manager)).send({ spaceId: 'x' }).expect(400);
  });

  it('pause and activate; edits only while active/paused', async () => {
    const id = (await post(manager, body()).expect(201)).body.id;
    expect((await t.http().post(`/api/v1/offers/mine/${id}/pause`).set(auth(manager)).expect(200)).body.status).toBe('paused');
    await t.http().post(`/api/v1/offers/mine/${id}/pause`).set(auth(manager)).expect(409);
    expect((await t.http().post(`/api/v1/offers/mine/${id}/activate`).set(auth(manager)).expect(200)).body.status).toBe('active');
    await t.mongo.collection('space_offers').updateMany({}, { $set: { status: 'booked' } });
    await t.http().patch(`/api/v1/offers/mine/${id}`).set(auth(manager)).send({ discountPercent: 10 }).expect(409);
    await t.http().post(`/api/v1/offers/mine/${id}/activate`).set(auth(manager)).expect(409);
  });

  it('activate re-validates against the current base price and expiry', async () => {
    const id = (await post(manager, body()).expect(201)).body.id;
    await t.http().post(`/api/v1/offers/mine/${id}/pause`).set(auth(manager)).expect(200);
    await t.http().patch(`/api/v1/spaces/mine/${spaceId}`).set(auth(manager)).send({ basePrice: 400000 }).expect(200);
    const r = await t.http().post(`/api/v1/offers/mine/${id}/activate`).set(auth(manager)).expect(200);
    expect(r.body).toMatchObject({ originalPrice: 400000, discountAmount: 120000, finalPrice: 280000 });
    await t.http().post(`/api/v1/offers/mine/${id}/pause`).set(auth(manager)).expect(200);
    await t.mongo.collection('space_offers').updateMany({}, { $set: { expiresAt: new Date(Date.now() - 1000) } });
    await t.http().post(`/api/v1/offers/mine/${id}/activate`).set(auth(manager)).expect(409);
  });

  it('students cannot use the owner API', async () => {
    const s = await newUser(t, '09129990001');
    await post(s, body()).expect(403);
  });
});
