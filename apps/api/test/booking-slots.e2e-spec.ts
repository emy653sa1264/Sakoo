import { getModelToken } from '@nestjs/mongoose';
import { Types, type Model } from 'mongoose';
import { createTestApp, TestApp } from './test-app.js';
import { adminLogin, auth } from './helpers.js';
import { approvedUser, clubManagerInput, makeClub, spaceBody } from './space-helpers.js';
import { SlotsService } from '../src/bookings/slots.service.js';
import { Space, type SpaceDocument } from '../src/spaces/space.schema.js';
import { addDays, tehranDate, tehranInstant, weekdayOf } from '../src/training/tehran.js';

const nextSaturday = () => {
  let d = addDays(tehranDate(), 7);
  while (weekdayOf(d) !== 0) d = addDays(d, 1);
  return d;
};
const ALL_WEEK = [0, 1, 2, 3, 4, 5, 6].map((day) => ({ day, start: '08:00', end: '20:00' }));

describe('bookings: availability and slot reservation', () => {
  let t: TestApp;
  let admin: string;
  let manager: string;
  let slots: SlotsService;
  let spaces: Model<Space>;
  beforeAll(async () => {
    t = await createTestApp();
    slots = t.app.get(SlotsService);
    spaces = t.app.get(getModelToken(Space.name));
  });
  afterAll(async () => { await t.close(); });
  beforeEach(async () => {
    await t.reset();
    admin = (await adminLogin(t)).token;
    manager = (await approvedUser(t, admin, '09121000001', clubManagerInput(t))).token;
    await makeClub(t, manager);
  });

  async function makeSpace(over: Record<string, unknown> = {}, publish = true): Promise<SpaceDocument> {
    const r = await t.http().post('/api/v1/spaces/mine').set(auth(manager)).send(await spaceBody(t, manager, over)).expect(201);
    if (publish) await t.http().post(`/api/v1/admin/spaces/${r.body.id}/approve`).set(auth(admin)).expect(200);
    return (await spaces.findById(r.body.id))!;
  }
  const keys = (bookingId?: Types.ObjectId) => t.mongo.collection('booking_slots').find(bookingId ? { bookingId } : {}).toArray();
  const bid = () => new Types.ObjectId();

  it('lists hourly slots of a window as free, and one slot per window for session spaces', async () => {
    const sat = nextSaturday();
    const hourly = await makeSpace({ schedule: [{ day: 0, start: '14:00', end: '18:00' }] });
    const [day] = await slots.availability(hourly.id, sat, 1);
    expect(day!.date).toBe(sat);
    expect(day!.slots.map((s) => `${s.start}-${s.end}:${s.state}:${s.price}`)).toEqual([
      '14:00-15:00:free:300000', '15:00-16:00:free:300000', '16:00-17:00:free:300000', '17:00-18:00:free:300000',
    ]);
    const session = await makeSpace({ pricingType: 'session', basePrice: 500000, schedule: [{ day: 0, start: '09:00', end: '11:00' }, { day: 0, start: '16:00', end: '18:00' }] });
    const [sd] = await slots.availability(session.id, sat, 1);
    expect(sd!.slots.map((s) => `${s.start}-${s.end}:${s.price}`)).toEqual(['09:00-11:00:500000', '16:00-18:00:500000']);
    const [other] = await slots.availability(hourly.id, addDays(sat, 1), 1);
    expect(other!.slots).toEqual([]);
  });

  it('marks reserved slots booked and elapsed slots past', async () => {
    const sat = nextSaturday();
    const s = await makeSpace({ schedule: [{ day: 0, start: '14:00', end: '18:00' }] });
    await slots.reserve(s, sat, '15:00', 2, bid());
    const [day] = await slots.availability(s.id, sat, 1);
    expect(day!.slots.map((x) => x.state)).toEqual(['free', 'booked', 'booked', 'free']);
    const [later] = await slots.availability(s.id, sat, 1, tehranInstant(sat, '14:50'));
    expect(later!.slots.map((x) => x.state)).toEqual(['past', 'past', 'booked', 'free']);
  });

  it('reserving the same slot twice conflicts with 409 SLOT_TAKEN', async () => {
    const sat = nextSaturday();
    const s = await makeSpace({ schedule: [{ day: 0, start: '14:00', end: '18:00' }] });
    expect(await slots.reserve(s, sat, '14:00', 1, bid())).toEqual({ end: '15:00', durationMinutes: 60 });
    await expect(slots.reserve(s, sat, '14:00', 1, bid())).rejects.toMatchObject({ status: 409, code: 'SLOT_TAKEN' });
    expect(await keys()).toHaveLength(1);
  });

  it('overlapping ranges conflict and leave no stray keys; adjacent ranges do not', async () => {
    const sat = nextSaturday();
    const s = await makeSpace({ schedule: [{ day: 0, start: '14:00', end: '22:00' }] });
    const existing = bid();
    await slots.reserve(s, sat, '19:00', 1, existing);
    const loser = bid();
    await expect(slots.reserve(s, sat, '18:00', 2, loser)).rejects.toMatchObject({ status: 409 });
    expect(await keys(loser)).toHaveLength(0);
    expect(await keys()).toHaveLength(1);
    await expect(slots.reserve(s, sat, '18:00', 1, bid())).resolves.toMatchObject({ end: '19:00' });
    await expect(slots.reserve(s, sat, '20:00', 2, bid())).resolves.toMatchObject({ end: '22:00', durationMinutes: 120 });
    expect(await keys()).toHaveLength(4);
  });

  it('release frees the slot for the next customer', async () => {
    const sat = nextSaturday();
    const s = await makeSpace({ schedule: [{ day: 0, start: '14:00', end: '18:00' }] });
    const first = bid();
    await slots.reserve(s, sat, '14:00', 2, first);
    await slots.release(first);
    expect(await keys()).toHaveLength(0);
    await expect(slots.reserve(s, sat, '14:00', 2, bid())).resolves.toBeDefined();
  });

  it('a session space books a whole window once', async () => {
    const sat = nextSaturday();
    const s = await makeSpace({ pricingType: 'session', schedule: [{ day: 0, start: '09:00', end: '11:00' }] });
    await expect(slots.reserve(s, sat, '09:30', 1, bid())).rejects.toMatchObject({ status: 400 });
    await expect(slots.reserve(s, sat, '09:00', 2, bid())).rejects.toMatchObject({ status: 400 });
    await expect(slots.reserve(s, sat, '09:00', 1, bid())).resolves.toEqual({ end: '11:00', durationMinutes: 120 });
    await expect(slots.reserve(s, sat, '09:00', 1, bid())).rejects.toMatchObject({ status: 409 });
  });

  it('rejects slots outside the schedule, on closed days, in the past, too soon or beyond 60 days', async () => {
    const sat = nextSaturday();
    const s = await makeSpace({ schedule: [{ day: 0, start: '14:00', end: '18:00' }] });
    await expect(slots.reserve(s, sat, '13:00', 1, bid())).rejects.toMatchObject({ status: 400 });
    await expect(slots.reserve(s, sat, '17:00', 2, bid())).rejects.toMatchObject({ status: 400 });
    await expect(slots.reserve(s, sat, '14:30', 1, bid())).rejects.toMatchObject({ status: 400 });
    await expect(slots.reserve(s, addDays(sat, 1), '14:00', 1, bid())).rejects.toMatchObject({ status: 400 });
    await expect(slots.reserve(s, addDays(tehranDate(), -1), '14:00', 1, bid())).rejects.toMatchObject({ status: 400 });
    await expect(slots.reserve(s, sat, '14:00', 1, bid(), tehranInstant(sat, '13:40'))).rejects.toMatchObject({ status: 400 });
    await expect(slots.reserve(s, sat, '14:00', 1, bid(), tehranInstant(sat, '13:20'))).resolves.toBeDefined();
    let far = addDays(tehranDate(), 61);
    while (weekdayOf(far) !== 0) far = addDays(far, 1);
    await expect(slots.reserve(s, far, '14:00', 1, bid())).rejects.toMatchObject({ status: 400 });
    expect(await keys()).toHaveLength(1);
  });

  it('10 parallel reservations of one slot: exactly one wins, one key set remains', async () => {
    const sat = nextSaturday();
    const s = await makeSpace({ schedule: ALL_WEEK });
    const ids = Array.from({ length: 10 }, bid);
    const results = await Promise.allSettled(ids.map((id) => slots.reserve(s, sat, '18:00', 2, id)));
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    const rejected = results.filter((r): r is PromiseRejectedResult => r.status === 'rejected');
    expect(rejected).toHaveLength(9);
    expect(rejected.every((r) => r.reason.status === 409)).toBe(true);
    const rows = await keys();
    expect(rows.map((r) => r.key).sort()).toEqual([`${s.id}|${sat}|18:00`, `${s.id}|${sat}|19:00`]);
    expect(new Set(rows.map((r) => String(r.bookingId))).size).toBe(1);
  });

  it('GET /spaces/:id/availability is public and only for published spaces', async () => {
    const sat = nextSaturday();
    const pub = await makeSpace({ schedule: [{ day: 0, start: '14:00', end: '16:00' }] });
    const res = await t.http().get(`/api/v1/spaces/${pub.id}/availability?from=${sat}&days=2`).expect(200);
    expect(res.body).toHaveLength(2);
    expect(res.body[0].slots).toHaveLength(2);
    const pending = await makeSpace({}, false);
    await t.http().get(`/api/v1/spaces/${pending.id}/availability`).expect(404);
    await t.http().get(`/api/v1/spaces/${pub.id}/availability?days=15`).expect(400);
    await t.http().get(`/api/v1/spaces/${pub.id}/availability?from=nope`).expect(400);
  });
});
