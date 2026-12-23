import { randomInt } from 'node:crypto';
import { Types } from 'mongoose';
import { createTestApp, TestApp } from './test-app.js';
import { newUser, coachInput, adminLogin, auth, NID } from './helpers.js';
import { makeCoach } from './training-helpers.js';
import { IdentityBackfill } from '../src/registrations/identity-backfill.js';

/** «یک نفر = یک حساب = یک کد ملی»: a national id belongs to one account once an admin approves it. */
describe('national id ↔ account (identity)', () => {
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

  const A = '/api/v1/admin/registrations';
  const submit = (token: string, body: object) => t.http().post('/api/v1/registrations').set(auth(token)).send(body);
  const approve = (id: string) => t.http().post(`${A}/${id}/approve`).set(auth(admin));
  const userDoc = (mobile: string) => t.mongo.collection('users').findOne({ mobile });
  const parentInput = (over: Record<string, unknown> = {}) => ({
    role: 'parent',
    firstName: 'رضا',
    lastName: 'کریمی',
    nationalId: NID[0],
    termsAccepted: true,
    relation: 'father',
    studentName: 'مینا کریمی',
    disciplineId: 'taekwondo',
    provinceId: 'fars',
    cityId: 'fars-shiraz',
    ...over,
  });

  /** A coach application submitted and approved by the admin (binds NID[0] to 09121700001). */
  async function boundCoach(mobile = '09121700001') {
    const token = await newUser(t, mobile);
    const id = (await submit(token, await coachInput(t, token)).expect(201)).body.id as string;
    await approve(id).expect(200);
    return token;
  }

  it('approval binds the national id to the account and verifies it', async () => {
    await boundCoach();
    const u = await userDoc('09121700001');
    expect(u?.nationalId).toBe(NID[0]);
    expect(u?.identityVerified).toBe(true);
  });

  it('another account submitting a bound id → 409 with only the masked mobile', async () => {
    await boundCoach('09121704567');
    const other = await newUser(t, '09121700002');
    const r = await submit(other, parentInput()).expect(409);
    expect(r.body.code).toBe('NATIONAL_ID_IN_USE');
    expect(r.body.message).toBe('این کد ملی متعلق به حساب دیگری با شمارهٔ ۰۹۱۲•••۵۶۷ است. با همان حساب وارد شوید.');
    expect(Object.keys(r.body).sort()).toEqual(['code', 'message', 'statusCode'].sort());
    expect(await t.mongo.collection('applications').countDocuments({ role: 'parent' })).toBe(0);
  });

  it('a pending (unapproved) application does not reserve the id', async () => {
    const a = await newUser(t, '09121700001');
    await submit(a, await coachInput(t, a)).expect(201);
    const b = await newUser(t, '09121700002');
    await submit(b, parentInput()).expect(201);
  });

  it('the same account submitting a different id for another role → 422 NATIONAL_ID_MISMATCH', async () => {
    const token = await boundCoach();
    const r = await submit(token, parentInput({ nationalId: NID[1] })).expect(422);
    expect(r.body.code).toBe('NATIONAL_ID_MISMATCH');
    expect(r.body.message).toBe('کد ملی با کد ملی ثبت‌شده در حساب شما یکی نیست.');
  });

  it('verified identity overrides posted names and id on a new role', async () => {
    const token = await boundCoach();
    // The posted id is the same person's (anything else is refused above); names typed differently are ignored.
    await submit(token, parentInput({ firstName: 'حسن', lastName: 'نامی' })).expect(201);
    const app = await t.mongo.collection('applications').findOne({ role: 'parent' });
    expect(app?.data).toMatchObject({ firstName: 'علی', lastName: 'رضایی', nationalId: NID[0] });
    expect(app?.searchName).toBe('علی رضایی');
    const u = await userDoc('09121700001');
    expect(u).toMatchObject({ firstName: 'علی', lastName: 'رضایی' });
  });

  it('approval race: two pending applications with the same id → the second approval is 409 and stays pending', async () => {
    const a = await newUser(t, '09121700001');
    const b = await newUser(t, '09121700002');
    const idA = (await submit(a, await coachInput(t, a)).expect(201)).body.id as string;
    const idB = (await submit(b, parentInput()).expect(201)).body.id as string;
    await approve(idA).expect(200);
    const r = await approve(idB).expect(409);
    expect(r.body.code).toBe('NATIONAL_ID_IN_USE');
    const app = await t.mongo.collection('applications').findOne({ _id: new Types.ObjectId(idB) });
    expect(app?.status).toBe('pending');
    const u = await userDoc('09121700002');
    expect(u?.nationalId).toBeUndefined();
    expect(u?.roles).toEqual([expect.objectContaining({ role: 'parent', status: 'pending' })]);
  });

  it('GET /registrations/identity returns only the caller\'s identity; 401 when signed out', async () => {
    await t.http().get('/api/v1/registrations/identity').expect(401);
    const bound = await boundCoach();
    const r = await t.http().get('/api/v1/registrations/identity').set(auth(bound)).expect(200);
    expect(r.body).toEqual({ firstName: 'علی', lastName: 'رضایی', nationalId: NID[0], birthDate: '1990-04-12', locked: true });
    const fresh = await newUser(t, '09121700002');
    const r2 = await t.http().get('/api/v1/registrations/identity').set(auth(fresh)).expect(200);
    expect(r2.body).toEqual({ birthDate: '1990-04-12', locked: false });
  });

  it('correction resubmit keeps the verified identity', async () => {
    const token = await boundCoach();
    const id = (await submit(token, parentInput()).expect(201)).body.id as string;
    const c = await t.http().post(`${A}/${id}/request-correction`).set(auth(admin)).send({ message: 'نام فرزند را کامل بنویسید.', items: [{ key: 'personal' }] });
    expect(c.status, JSON.stringify(c.body)).toBe(200);
    const r = await t.http().patch(`/api/v1/registrations/${id}`).set(auth(token)).send({ nationalId: NID[1] }).expect(422);
    expect(r.body.code).toBe('NATIONAL_ID_MISMATCH');
    await t.http().patch(`/api/v1/registrations/${id}`).set(auth(token)).send({ firstName: 'حسن' }).expect(200);
    const after = await t.mongo.collection('applications').findOne({ _id: new Types.ObjectId(id) });
    expect(after?.data).toMatchObject({ firstName: 'علی', nationalId: NID[0] });
  });

  describe('coach-created student accounts', () => {
    const add = (token: string, over: Record<string, unknown> = {}) =>
      t.http().post('/api/v1/coach/students').set(auth(token)).send({ firstName: 'نیما', lastName: 'احمدی', mobile: '09121600011', nationalId: NID[4], birthDate: '2012-04-12', ...over });

    it('a bound id → 409 NATIONAL_ID_IN_USE with no phone number (the coach is not the owner), no account created', async () => {
      const coach = await makeCoach(t, '09121600001', '4218');
      await boundCoach('09121704567');
      const r = await add(coach.token, { nationalId: NID[0] }).expect(409);
      expect(r.body.code).toBe('NATIONAL_ID_IN_USE');
      expect(r.body.message).not.toMatch(/[0-9۰-۹]/);
      expect(await userDoc('09121600011')).toBeNull();
    });

    it('stores the id on the new account, unverified', async () => {
      const coach = await makeCoach(t, '09121600001', '4218');
      await add(coach.token).expect(201);
      const u = await userDoc('09121600011');
      expect(u).toMatchObject({ nationalId: NID[4], identityVerified: false });
    });
  });

  describe('startup backfill', () => {
    async function approvedApp(userId: Types.ObjectId, nationalId: string, decidedAt = new Date(), extra: Record<string, unknown> = {}) {
      await t.mongo.collection('applications').insertOne({
        userId, role: 'coach', status: 'approved', open: false, trackingCode: String(randomInt(1e6, 1e7)),
        data: { firstName: 'x', lastName: 'y', nationalId, ...extra }, searchName: 'x y', items: [], history: [],
        submittedAt: decidedAt, decidedAt,
      });
    }
    const insertUser = async (mobile: string, set: Record<string, unknown> = {}) =>
      (await t.mongo.collection('users').insertOne({ mobile, roles: [], ...set })).insertedId;

    it('sets ids from the latest approved application, skips duplicates, and is idempotent', async () => {
      const a = await insertUser('09121800001');
      const b = await insertUser('09121800002');
      const c = await insertUser('09121800003');
      const d = await insertUser('09121800004');
      const e = await insertUser('09121800005', { nationalId: NID[3], identityVerified: true });
      await approvedApp(a, NID[1], new Date('2025-01-01'));
      await approvedApp(a, NID[0], new Date('2025-06-01')); // latest wins
      await approvedApp(b, NID[2]); // b and c would share it → neither
      await approvedApp(c, NID[2]);
      await approvedApp(d, NID[3]); // already held by e → skipped
      await t.mongo.collection('applications').insertOne({
        userId: d, role: 'parent', status: 'pending', open: true, trackingCode: '1234567', data: { nationalId: NID[4] },
        searchName: 'x', items: [], history: [], submittedAt: new Date(),
      }); // pending never counts
      const backfill = t.app.get(IdentityBackfill);
      await backfill.run();
      await backfill.run();
      const byId = async (id: Types.ObjectId) => t.mongo.collection('users').findOne({ _id: id });
      expect(await byId(a)).toMatchObject({ nationalId: NID[0], identityVerified: true });
      expect((await byId(b))?.nationalId).toBeUndefined();
      expect((await byId(c))?.nationalId).toBeUndefined();
      expect((await byId(d))?.nationalId).toBeUndefined();
      expect((await byId(e))?.nationalId).toBe(NID[3]);
    });

    it('an id typed by a coach (added student) is stored unverified', async () => {
      const a = await insertUser('09121800001');
      await approvedApp(a, NID[1], new Date(), { addedByCoach: true });
      await t.app.get(IdentityBackfill).run();
      expect(await t.mongo.collection('users').findOne({ _id: a })).toMatchObject({ nationalId: NID[1], identityVerified: false });
    });
  });
});
