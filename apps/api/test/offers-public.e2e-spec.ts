import { createTestApp, TestApp } from './test-app.js';
import { adminLogin, auth } from './helpers.js';
import { approvedUser, clubManagerInput, coachRegistration, makeClub, spaceBody } from './space-helpers.js';
import { inHours, nextDate, publishedSpace } from './offers-helpers.js';
import { OffersExpiryJob } from '../src/offers/offers.expiry.job.js';

describe('offers: public API and expiry', () => {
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
  const make = async (over: Record<string, unknown> = {}, tk = manager) => (await t.http().post('/api/v1/offers/mine').set(auth(tk)).send(body(over)).expect(201)).body;
  const list = (q = '') => t.http().get(`/api/v1/offers${q}`).expect(200);

  it('lists active offers with card fields, no token needed', async () => {
    const o = await make();
    const r = await list();
    expect(r.body.total).toBe(1);
    expect(r.body.items[0]).toMatchObject({
      id: o.id, spaceId, spaceName: 'سالن تاتامی A', clubName: 'باشگاه آرین', sportId: 'taekwondo', cityId: 'fars-shiraz',
      date, start: '08:00', end: '09:00', originalPrice: 300000, discountPercent: 30, finalPrice: 210000,
    });
    expect(r.body.items[0].imageUrl).toMatch(/^\/api\/v1\/public\/files\//);
    expect(r.body.items[0].ownerId).toBeUndefined();
  });

  it('hides paused, expired and booked offers, and offers of unpublished spaces', async () => {
    const a = await make({ start: '08:00' });
    const b = await make({ start: '09:00' });
    const c = await make({ start: '10:00' });
    await make({ start: '11:00' });
    await t.http().post(`/api/v1/offers/mine/${a.id}/pause`).set(auth(manager)).expect(200);
    await t.mongo.collection('space_offers').updateOne({ _id: new (await import('mongoose')).Types.ObjectId(b.id) }, { $set: { expiresAt: new Date(Date.now() - 1000) } });
    await t.mongo.collection('space_offers').updateOne({ _id: new (await import('mongoose')).Types.ObjectId(c.id) }, { $set: { status: 'booked' } });
    expect((await list()).body.items.map((i: { start: string }) => i.start)).toEqual(['11:00']);
    await t.http().post(`/api/v1/spaces/mine/${spaceId}/active`).set(auth(manager)).send({ active: false }).expect(200);
    expect((await list()).body.total).toBe(0);
  });

  it('filters by sport and city and paginates', async () => {
    const other = await publishedSpace(t, coach, admin, { sportId: 'wushu', cityId: 'fars-shiraz' });
    await make();
    await make({ start: '09:00' });
    await make({ spaceId: other }, coach);
    expect((await list()).body.total).toBe(3);
    expect((await list('?sportId=wushu')).body.items).toHaveLength(1);
    expect((await list('?sportId=judo')).body.total).toBe(0);
    expect((await list('?cityId=fars-shiraz&sportId=taekwondo')).body.total).toBe(2);
    const p = await t.http().get('/api/v1/offers?pageSize=2&page=2').expect(200);
    expect(p.body).toMatchObject({ total: 3, page: 2, pageSize: 2 });
    expect(p.body.items).toHaveLength(1);
  });

  it('GET /spaces/:id/offers lists active offers of one published space', async () => {
    await make();
    const paused = await make({ start: '09:00' });
    await t.http().post(`/api/v1/offers/mine/${paused.id}/pause`).set(auth(manager)).expect(200);
    const r = await t.http().get(`/api/v1/spaces/${spaceId}/offers`).expect(200);
    expect(r.body).toHaveLength(1);
    expect(r.body[0]).toMatchObject({ start: '08:00', finalPrice: 210000 });
    await t.http().get('/api/v1/spaces/000000000000000000000000/offers').expect(404);
    const pending = (await t.http().post('/api/v1/spaces/mine').set(auth(coach)).send(await spaceBody(t, coach)).expect(201)).body.id;
    await t.http().get(`/api/v1/spaces/${pending}/offers`).expect(404);
  });

  it('expiry job flips overdue offers to expired and they leave the public list in one run', async () => {
    const a = await make();
    const b = await make({ start: '09:00' });
    await t.mongo.collection('space_offers').updateOne({ _id: new (await import('mongoose')).Types.ObjectId(a.id) }, { $set: { expiresAt: new Date(Date.now() - 60_000) } });
    await t.http().post(`/api/v1/offers/mine/${b.id}/pause`).set(auth(manager)).expect(200);
    await t.mongo.collection('space_offers').updateOne({ _id: new (await import('mongoose')).Types.ObjectId(b.id) }, { $set: { expiresAt: new Date(Date.now() - 60_000) } });
    const live = await make({ start: '10:00' });
    const r = await t.app.get(OffersExpiryJob).run();
    expect(r.expired).toBe(2);
    const mine = (await t.http().get('/api/v1/offers/mine').set(auth(manager)).expect(200)).body as { id: string; status: string }[];
    expect(Object.fromEntries(mine.map((o) => [o.id, o.status]))).toEqual({ [a.id]: 'expired', [b.id]: 'expired', [live.id]: 'active' });
    expect((await list()).body.total).toBe(1);
    expect((await t.app.get(OffersExpiryJob).run()).expired).toBe(0);
  });

  it('expiry job also expires offers whose slot has started', async () => {
    const o = await make();
    await t.mongo.collection('space_offers').updateOne({ _id: new (await import('mongoose')).Types.ObjectId(o.id) }, { $set: { date: '2020-01-04' } });
    expect((await t.app.get(OffersExpiryJob).run()).expired).toBe(1);
  });

  it('is not scheduled under NODE_ENV=test', () => {
    expect(t.app.get(OffersExpiryJob).isScheduled()).toBe(false);
  });
});
