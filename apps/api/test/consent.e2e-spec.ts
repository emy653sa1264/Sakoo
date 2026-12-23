import { Types } from 'mongoose';
import { createTestApp, TestApp } from './test-app.js';
import { adminLogin, createUser, login, studentInput, nationalIdFor } from './helpers.js';
import { auth, eventually, makeCoach, makeParent, makeStudent } from './training-helpers.js';
import { balance, fund, linkChild, oid, publish, register, world } from './competition-helpers.js';

const API = '/api/v1';
const CHILD = '2014-04-12';

describe('parental consent for under-18s', () => {
  let t: TestApp;
  let admin: string;
  let coach: { id: string; token: string };
  let child: { id: string; token: string };
  let parent: { id: string; token: string };
  beforeAll(async () => { t = await createTestApp(); });
  afterAll(async () => { await t.close(); });
  beforeEach(async () => {
    await t.reset();
    admin = (await adminLogin(t)).token;
    coach = await makeCoach(t, '09121900001', '4218');
    child = await makeStudent(t, '09121900011', coach.id, 'سارا', 'محمدی', CHILD);
    parent = await makeParent(t, '09121900021');
    await fund(t, child.id, 1_000_000);
  });

  const me = async (token: string) => (await t.http().get(`${API}/consent/me`).set(auth(token)).expect(200)).body;
  const list = async (token = parent.token) => (await t.http().get(`${API}/parent/consents`).set(auth(token)).expect(200)).body.items;
  const decide = (id: string, approve: boolean, token = parent.token) => t.http().post(`${API}/parent/consents/${id}`).set(auth(token)).send({ approve });
  const course = async (price = 100_000) => {
    const c = (await t.http().post(`${API}/coach/courses`).set(auth(coach.token)).send({ title: 'پومسه', price, lessons: [{ title: 'یک', text: 'متن' }] }).expect(201)).body;
    await t.http().patch(`${API}/admin/courses/${c.id}`).set(auth(admin)).send({ status: 'published' }).expect(200);
    return c.id as string;
  };
  const buy = (id: string, token = child.token) => t.http().post(`${API}/courses/${id}/buy`).set(auth(token)).send({ payWith: 'wallet' });
  const withdraw = (amount = 100_000) => t.http().post(`${API}/wallet/withdrawals`).set(auth(child.token)).send({ amount, sheba: 'IR820540102680020817909002', accountHolder: 'سارا محمدی' });
  const notes = (userId: string, type: string) => t.mongo.collection('notifications').countDocuments({ userId: oid(userId), type });

  it('a child buys only after a linked parent approves; the parent is asked once', async () => {
    const id = await course();
    expect((await buy(id).expect(403)).body.code).toBe('GUARDIAN_REQUIRED');
    await linkChild(t, parent.id, child.id);
    expect((await buy(id).expect(403)).body.code).toBe('GUARDIAN_APPROVAL_REQUIRED');
    await buy(id).expect(403);
    await eventually(async () => expect(await notes(parent.id, 'consent_requested')).toBe(1));
    expect(await balance(t, child.id)).toBe(1_000_000);

    const [r] = await list();
    expect(r).toMatchObject({ kind: 'course', amount: 100_000, status: 'pending', child: { id: child.id, name: 'سارا محمدی' } });
    // Neither the child nor another parent can approve.
    const stranger = await makeParent(t, '09121900022', 'ناصر');
    await decide(r.id, true, stranger.token).expect(404);
    await decide(r.id, true, child.token).expect(403);
    expect(await list(stranger.token)).toEqual([]);

    await decide(r.id, true).expect(200);
    expect((await decide(r.id, false).expect(409)).body.code).toBe('CONSENT_DECIDED');
    await eventually(async () => expect(await notes(child.id, 'consent_decided')).toBe(1));
    await buy(id).expect(200);
    expect(await balance(t, child.id)).toBe(900_000);
  });

  it('a price change needs a new approval, and an old approval lapses', async () => {
    await linkChild(t, parent.id, child.id);
    const id = await course();
    await buy(id).expect(403);
    await decide((await list())[0].id, true).expect(200);
    await t.mongo.collection('courses').updateOne({ _id: oid(id) }, { $set: { price: 200_000 } });
    expect((await buy(id).expect(403)).body.code).toBe('GUARDIAN_APPROVAL_REQUIRED');
    await t.mongo.collection('courses').updateOne({ _id: oid(id) }, { $set: { price: 100_000 } });
    await t.mongo.collection('consent_requests').updateMany({ amount: 100_000 }, { $set: { decidedAt: new Date(Date.now() - 8 * 86_400_000) } });
    expect((await buy(id).expect(403)).body.code).toBe('GUARDIAN_APPROVAL_REQUIRED');
  });

  it('a rejection holds for a day without asking the parent again', async () => {
    await linkChild(t, parent.id, child.id);
    const id = await course();
    await buy(id).expect(403);
    await decide((await list())[0].id, false).expect(200);
    expect((await buy(id).expect(403)).body.code).toBe('GUARDIAN_REJECTED');
    expect((await list())[0].status).toBe('rejected');
    await t.mongo.collection('consent_requests').updateMany({}, { $set: { decidedAt: new Date(Date.now() - 2 * 86_400_000) } });
    expect((await buy(id).expect(403)).body.code).toBe('GUARDIAN_APPROVAL_REQUIRED');
  });

  it('one approval of a repeatable payment is spent once, also in parallel, and survives a failed attempt', async () => {
    await linkChild(t, parent.id, child.id);
    await withdraw().expect(403);
    await decide((await list())[0].id, true).expect(200);
    // The wallet cannot cover it: nothing was withdrawn, so the approval stays.
    await t.mongo.collection('wallet_entries').deleteMany({ userId: oid(child.id) });
    const failed = await withdraw();
    expect(failed.status).toBeGreaterThanOrEqual(400);
    expect(failed.body.code).not.toMatch(/GUARDIAN/);
    expect((await list())[0].status).toBe('approved');
    await fund(t, child.id, 1_000_001);
    const codes = (await Promise.all([withdraw(), withdraw(), withdraw()])).map((r) => r.status).sort();
    expect(codes).toEqual([201, 403, 403]);
    expect(await balance(t, child.id)).toBe(900_001);
  });

  it('a competition entry is held back, leaves no seat behind, and a parent registering the child needs no request', async () => {
    await linkChild(t, parent.id, child.id);
    const w = await world(t, admin);
    const id = await publish(w);
    expect((await register(t, child.token, id).expect(403)).body.code).toBe('GUARDIAN_APPROVAL_REQUIRED');
    expect(await t.mongo.collection('competition_registrations').countDocuments()).toBe(0);
    await fund(t, parent.id, 500_000);
    await register(t, parent.token, id, { athleteId: child.id }).expect(201);
  });

  it('adults are never asked; an unknown age must be entered, once', async () => {
    const adult = await makeStudent(t, '09121900012', coach.id, 'مینا', 'صادقی');
    await fund(t, adult.id, 1_000_000);
    const id = await course();
    await buy(id, adult.token).expect(200);

    await t.mongo.collection('users').updateOne({ _id: oid(child.id) }, { $unset: { birthDate: 1 } });
    await linkChild(t, parent.id, child.id);
    expect((await buy(id).expect(403)).body.code).toBe('BIRTH_DATE_REQUIRED');
    expect(await me(child.token)).toMatchObject({ needsBirthDate: true, minor: false, hasParent: true });
    const set = (birthDate: string) => t.http().post(`${API}/consent/birth-date`).set(auth(child.token)).send({ birthDate });
    await set('2999-01-01').expect(400);
    expect((await set(CHILD).expect(200)).body).toMatchObject({ birthDate: CHILD, minor: true, needsBirthDate: false });
    expect((await set('1990-01-01').expect(409)).body.code).toBe('BIRTH_DATE_LOCKED');
    await eventually(async () => expect(await notes(parent.id, 'consent_decided')).toBe(1));
    expect((await buy(id).expect(403)).body.code).toBe('GUARDIAN_APPROVAL_REQUIRED');
  });

  it('an account without any role is asked for its age too', async () => {
    const mobile = '09121900041';
    const u = await createUser(t, mobile);
    await t.mongo.collection('users').updateOne({ _id: u._id }, { $unset: { birthDate: 1 } });
    await fund(t, u.id, 1_000_000);
    expect((await buy(await course(), (await login(t, mobile)).token).expect(403)).body.code).toBe('BIRTH_DATE_REQUIRED');
  });

  it('a held-back booking or withdrawal cannot be reused with other details', async () => {
    await linkChild(t, parent.id, child.id);
    await withdraw().expect(403);
    const [r] = await list();
    expect(r.title).toContain('IR۸۲۰۵۴۰۱۰۲۶۸۰۰۲۰۸۱۷۹۰۹۰۰۲');
    await decide(r.id, true).expect(200);
    const other = (body: object) => t.http().post(`${API}/wallet/withdrawals`).set(auth(child.token)).send({ amount: 100_000, sheba: 'IR820540102680020817909002', accountHolder: 'سارا محمدی', ...body });
    await other({ accountHolder: 'ناصر دیگری' }).expect(403);
    await other({ amount: 200_000 }).expect(403);
    await other({}).expect(201);
  });

  it('only a super admin corrects a birth date, and it is audited', async () => {
    const patch = (token: string, id = child.id) => t.http().patch(`${API}/admin/users/${id}/birth-date`).set(auth(token)).send({ birthDate: '1999-01-01' });
    await patch(child.token).expect(403);
    await patch(admin, new Types.ObjectId().toHexString()).expect(404);
    await patch(admin).expect(200);
    expect(await me(child.token)).toMatchObject({ birthDate: '1999-01-01', minor: false });
    expect(await t.mongo.collection('audit_logs').findOne({ action: 'user.birth_date' })).toMatchObject({ entityId: child.id, changes: { birthDate: { before: CHILD, after: '1999-01-01' } } });
  });

  it('a student under 18 registers with a parent number and consent; the birth date is kept', async () => {
    const mobile = '09121900031';
    const u = await createUser(t, mobile);
    await t.mongo.collection('users').updateOne({ _id: u._id }, { $unset: { birthDate: 1 } });
    const token = (await login(t, mobile)).token;
    const send = async (over: Record<string, unknown>) => t.http().post(`${API}/registrations`).set(auth(token)).send({ ...(await studentInput(t, token, '4218')), nationalId: nationalIdFor(mobile), birthDate: CHILD, ...over });
    expect((await send({})).status).toBe(422);
    expect((await send({ guardianMobile: mobile, guardianConsent: true })).status).toBe(422);
    expect((await send({ guardianMobile: '09121900021' })).status).toBe(422);
    expect((await send({ guardianMobile: '09121900021', guardianConsent: true })).status).toBe(201);
    expect(await me(token)).toMatchObject({ birthDate: CHILD, minor: true, hasParent: false });
    // Posting an adult's date after a rejection does not make the account an adult.
    const reg = async () => String((await t.mongo.collection('applications').findOne({ role: 'student', status: 'pending', 'data.nationalId': nationalIdFor(mobile) }))!._id);
    await t.http().post(`${API}/admin/registrations/${await reg()}/reject`).set(auth(admin)).send({ message: 'مدارک ناقص است، دوباره بفرستید.' }).expect(200);
    expect((await send({ birthDate: '1990-01-01' })).status).toBe(422);
    expect((await send({ birthDate: '1990-01-01', guardianMobile: '09121900021', guardianConsent: true })).status).toBe(201);
    await t.http().post(`${API}/admin/registrations/${await reg()}/approve`).set(auth(admin)).expect(200);
    expect(await me(token)).toMatchObject({ birthDate: CHILD, minor: true });
  });
});
