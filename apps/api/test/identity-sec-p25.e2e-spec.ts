import { Types } from 'mongoose';
import { createTestApp, TestApp } from './test-app.js';
import { adminLogin, auth, coachInput, newUser, nationalIdFor } from './helpers.js';
import { makeCoach, makeStudent } from './training-helpers.js';
import { NID_CONFLICTS_PER_DAY } from '../src/registrations/registrations.service.js';

/** Security review of p25 (identity + coach links). */
describe('p25 security review', () => {
  let t: TestApp;
  beforeAll(async () => {
    t = await createTestApp();
  });
  afterAll(async () => {
    await t.close();
  });
  beforeEach(async () => {
    await t.reset();
  });

  const addStudent = (token: string, body: Record<string, unknown>) => t.http().post('/api/v1/coach/students').set(auth(token)).send(body);

  describe('coach invitations to existing students', () => {
    it('never reveal the stored name, and require the national id the student registered with', async () => {
      const coach = await makeCoach(t, '09121700001', '4218');
      const other = await makeCoach(t, '09121700002', '5218', 'مهدی', 'کریمی');
      const s = await makeStudent(t, '09121700011', other.id); // stored name: سارا محمدی
      const nid = nationalIdFor('09121700011');
      await t.mongo.collection('users').updateOne({ _id: new Types.ObjectId(s.id) }, { $set: { nationalId: nid, identityVerified: true } });

      const wrong = await addStudent(coach.token, { firstName: 'نام', lastName: 'دیگر', mobile: '09121700011', nationalId: nationalIdFor('09121700099'), birthDate: '2012-04-12' }).expect(409);
      expect(wrong.body.code).toBe('HAS_ACCOUNT');
      expect(JSON.stringify(wrong.body)).not.toContain('سارا');

      const ok = await addStudent(coach.token, { firstName: 'سارا', lastName: 'رضوی', mobile: '09121700011', nationalId: nid, birthDate: '2012-04-12' }).expect(201);
      expect(ok.body).toMatchObject({ invited: true, name: 'سارا رضوی' }); // the name the coach typed, not the stored one
      expect(JSON.stringify(ok.body)).not.toContain('محمدی');
    });

    it('after a decline, the same coach cannot invite again for 30 days', async () => {
      const coach = await makeCoach(t, '09121700001', '4218');
      const other = await makeCoach(t, '09121700002', '5218', 'مهدی', 'کریمی');
      const s = await makeStudent(t, '09121700011', other.id);
      const nid = nationalIdFor('09121700011');
      await t.mongo.collection('users').updateOne({ _id: new Types.ObjectId(s.id) }, { $set: { nationalId: nid, identityVerified: true } });
      const body = { firstName: 'سارا', lastName: 'رضوی', mobile: '09121700011', nationalId: nid, birthDate: '2012-04-12' };
      await addStudent(coach.token, body).expect(201);
      await t.http().post(`/api/v1/student/coach-invites/${coach.id}/decline`).set(auth(s.token)).expect(204);
      expect((await addStudent(coach.token, body).expect(409)).body.code).toBe('INVITE_DECLINED');
    });
  });

  describe('push review', () => {
    it('a coach typing a national id held by another account gets a refusal with no phone number in it', async () => {
      const coach = await makeCoach(t, '09121700001', '4218');
      const holder = await newUser(t, '09121700070');
      const app = await t.http().post('/api/v1/registrations').set(auth(holder)).send(await coachInput(t, holder, { nationalId: nationalIdFor('09121700070') })).expect(201);
      const admin = (await adminLogin(t)).token;
      await t.http().post(`/api/v1/admin/registrations/${app.body.id}/approve`).set(auth(admin)).expect(200);
      const r = await addStudent(coach.token, { firstName: 'نیما', lastName: 'احمدی', mobile: '09121700071', nationalId: nationalIdFor('09121700070'), birthDate: '2012-04-12' }).expect(409);
      expect(r.body.code).toBe('NATIONAL_ID_IN_USE');
      expect(r.body.message).not.toMatch(/[0-9۰-۹]/);
    });

    it('a coach gets at most 3 tries a day per existing number (no guessing a national id against one mobile)', async () => {
      const coach = await makeCoach(t, '09121700001', '4218');
      const other = await makeCoach(t, '09121700002', '5218', 'مهدی', 'کریمی');
      await makeStudent(t, '09121700011', other.id);
      const guess = (n: number) => addStudent(coach.token, { firstName: 'سارا', lastName: 'رضوی', mobile: '09121700011', nationalId: nationalIdFor(`0912170009${n}`), birthDate: '2012-04-12' });
      for (let i = 0; i < 3; i++) expect((await guess(i).expect(409)).body.code).toBe('HAS_ACCOUNT');
      expect((await guess(3).expect(429)).body.code).toBe('TOO_MANY_REQUESTS');
      // Even the right id is refused once the tries are used up.
      expect((await addStudent(coach.token, { firstName: 'سارا', lastName: 'رضوی', mobile: '09121700011', nationalId: nationalIdFor('09121700011'), birthDate: '2012-04-12' }).expect(429)).body.code).toBe('TOO_MANY_REQUESTS');
    });
  });

  describe('unverified (coach-typed) national ids', () => {
    it('do not block the real owner, and a document-checked approval takes the id over', async () => {
      const coach = await makeCoach(t, '09121700001', '4218');
      const nid = nationalIdFor('09121700050');
      // A coach creates an account and types someone else's national id.
      await addStudent(coach.token, { firstName: 'نیما', lastName: 'احمدی', mobile: '09121700051', nationalId: nid, birthDate: '2012-04-12' }).expect(201);

      // The real owner registers with their own id: not blocked.
      const owner = await newUser(t, '09121700050');
      const app = await t.http().post('/api/v1/registrations').set(auth(owner)).send(await coachInput(t, owner, { nationalId: nid })).expect(201);
      const admin = (await adminLogin(t)).token;
      await t.http().post(`/api/v1/admin/registrations/${app.body.id}/approve`).set(auth(admin)).expect(200);

      const ownerDoc = await t.mongo.collection('users').findOne({ mobile: '09121700050' });
      const typoDoc = await t.mongo.collection('users').findOne({ mobile: '09121700051' });
      expect(ownerDoc).toMatchObject({ nationalId: nid, identityVerified: true });
      expect(typoDoc?.nationalId).toBeUndefined();
    });
  });

  it(`answers at most ${NID_CONFLICTS_PER_DAY} national-id conflicts a day per user (no lookup farming)`, async () => {
    const holder = await newUser(t, '09121700060');
    const app = await t.http().post('/api/v1/registrations').set(auth(holder)).send(await coachInput(t, holder, { nationalId: nationalIdFor('09121700060') })).expect(201);
    const admin = (await adminLogin(t)).token;
    await t.http().post(`/api/v1/admin/registrations/${app.body.id}/approve`).set(auth(admin)).expect(200);

    const prober = await newUser(t, '09121700061');
    const body = await coachInput(t, prober, { nationalId: nationalIdFor('09121700060') });
    for (let i = 0; i < NID_CONFLICTS_PER_DAY; i++) {
      expect((await t.http().post('/api/v1/registrations').set(auth(prober)).send(body).expect(409)).body.code).toBe('NATIONAL_ID_IN_USE');
    }
    expect((await t.http().post('/api/v1/registrations').set(auth(prober)).send(body).expect(429)).body.code).toBe('TOO_MANY_REQUESTS');
  });
});
