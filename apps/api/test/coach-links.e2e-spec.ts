import { nationalIdFor } from './helpers.js';
import { Types } from 'mongoose';
import { createTestApp, TestApp } from './test-app.js';
import { makeCoach, makeStudent, makeParent, auth, eventually, classBody } from './training-helpers.js';
import { adminLogin, newUser, studentInput } from './helpers.js';
import { CoachLinksService, STUDENT_ADD_COACH_DAILY_LIMIT } from '../src/training/coach-links.service.js';
import { UsersService } from '../src/users/users.service.js';

type U = { id: string; token: string };

describe('a student with several coaches (coach_links)', () => {
  let t: TestApp;
  let ali: U; // coach 4218
  let maryam: U; // coach 5218
  let sara: U; // ali's student
  beforeAll(async () => {
    t = await createTestApp();
  });
  afterAll(async () => {
    await t.close();
  });
  beforeEach(async () => {
    await t.reset();
    ali = await makeCoach(t, '09121700001', '4218');
    maryam = await makeCoach(t, '09121700002', '5218', 'مریم', 'کاظمی');
    sara = await makeStudent(t, '09121700011', ali.id);
  });

  const get = (u: U, path: string) => t.http().get(`/api/v1/${path}`).set(auth(u.token));
  const post = (u: U, path: string, body: object = {}) => t.http().post(`/api/v1/${path}`).set(auth(u.token)).send(body);
  const del = (u: U, path: string) => t.http().delete(`/api/v1/${path}`).set(auth(u.token));
  const rosterIds = async (u: U) => ((await get(u, 'coach/students').expect(200)).body as { id: string }[]).map((s) => s.id);
  const links = () => t.mongo.collection('coach_links');
  const addCoach = (code: string, u: U = sara) => post(u, 'student/coaches', { coachCode: code });
  const newClass = async (u: U, title: string) => (await post(u, 'coach/classes', classBody({ title })).expect(201)).body.id as string;
  const enroll = (u: U, classId: string, studentId: string) => post(u, `coach/classes/${classId}/students`, { studentIds: [studentId] });

  it('backfill turns every approved student application with a coach into one active link (idempotent)', async () => {
    const nima = await makeStudent(t, '09121700012', maryam.id, 'نیما', 'احمدی');
    await links().deleteMany({});
    // A pending application never becomes a link.
    await t.mongo.collection('applications').insertOne({
      userId: new Types.ObjectId(), role: 'student', status: 'pending', open: true, trackingCode: '77777',
      data: { coachUserId: new Types.ObjectId(ali.id) }, searchName: 'x', items: [], history: [], submittedAt: new Date(),
    });
    const svc = t.app.get(CoachLinksService);
    await svc.backfill();
    await svc.backfill();
    const all = await links().find({}).toArray();
    expect(all).toHaveLength(2);
    expect(all.find((l) => String(l.studentId) === nima.id)).toMatchObject({ coachId: new Types.ObjectId(maryam.id), status: 'active', source: 'registration' });
    expect(await rosterIds(ali)).toEqual([sara.id]);
    expect(await rosterIds(maryam)).toEqual([nima.id]);
  });

  it('admin approval of a student application creates the active link', async () => {
    const token = await newUser(t, '09121700013');
    const id = (await t.http().post('/api/v1/registrations').set(auth(token)).send(await studentInput(t, token, '5218')).expect(201)).body.id;
    const admin = (await adminLogin(t)).token;
    await t.http().post(`/api/v1/admin/registrations/${id}/approve`).set(auth(admin)).expect(200);
    const user = await t.mongo.collection('users').findOne({ mobile: '09121700013' });
    await eventually(async () => {
      expect(await links().findOne({ studentId: user!._id })).toMatchObject({ coachId: new Types.ObjectId(maryam.id), status: 'active', source: 'registration' });
    });
    expect(await rosterIds(maryam)).toEqual([String(user!._id)]);
  });

  it('a student adds a second coach by code: both coaches see them, each sees only their own classes', async () => {
    const r = await addCoach('۵۲۱۸').expect(201);
    expect(r.body).toMatchObject({ id: maryam.id, name: 'مریم کاظمی', coachCode: '5218' });
    expect(await links().findOne({ studentId: new Types.ObjectId(sara.id), coachId: new Types.ObjectId(maryam.id) })).toMatchObject({
      status: 'active', source: 'student',
    });
    expect(await rosterIds(ali)).toEqual([sara.id]);
    expect(await rosterIds(maryam)).toEqual([sara.id]);
    await eventually(async () => {
      const n = (await get(maryam, 'notifications').expect(200)).body.items;
      expect(n.find((i: { type: string }) => i.type === 'student_added_coach')).toMatchObject({ link: `/coach/students/${sara.id}` });
    });

    const aliClass = await newClass(ali, 'کلاس علی');
    const maryamClass = await newClass(maryam, 'کلاس مریم');
    await enroll(ali, aliClass, sara.id).expect(200);
    await enroll(maryam, maryamClass, sara.id).expect(200);
    expect((await get(ali, `coach/students/${sara.id}`).expect(200)).body.classes.map((c: { title: string }) => c.title)).toEqual(['کلاس علی']);
    expect((await get(maryam, `coach/students/${sara.id}`).expect(200)).body.classes.map((c: { title: string }) => c.title)).toEqual(['کلاس مریم']);
    expect((await get(ali, 'coach/students').expect(200)).body[0].classes.map((c: { title: string }) => c.title)).toEqual(['کلاس علی']);

    const mine = (await get(sara, 'student/classes').expect(200)).body as { title: string; coachName: string }[];
    expect(mine.map((c) => [c.title, c.coachName]).sort()).toEqual([['کلاس علی', 'علی رضایی'], ['کلاس مریم', 'مریم کاظمی']]);
    const coaches = (await get(sara, 'student/coaches').expect(200)).body as { name: string; coachCode: string; disciplines: string[] }[];
    expect(coaches.map((c) => c.name)).toEqual(['علی رضایی', 'مریم کاظمی']);
    expect(coaches[1]).toMatchObject({ coachCode: '5218', disciplines: ['تکواندو'] });
    const dash = (await get(sara, 'student/dashboard').expect(200)).body;
    expect(dash.coaches.map((c: { name: string }) => c.name)).toEqual(['علی رضایی', 'مریم کاظمی']);
  });

  it('refuses unknown codes, a coach already linked, and the student’s own code; rate-limits adds', async () => {
    expect((await addCoach('9999').expect(404)).body.code).toBe('COACH_NOT_FOUND');
    expect((await addCoach('4218').expect(409)).body.code).toBe('ALREADY_LINKED');
    expect((await addCoach('12').expect(400)).body.code).toBe('VALIDATION_ERROR');
    // A coach who is also a student cannot add themselves.
    const users = t.app.get(UsersService);
    await users.addOrUpdateRole(new Types.ObjectId(maryam.id), { role: 'student', status: 'approved' });
    expect((await addCoach('5218', maryam).expect(409)).body.code).toBe('CANNOT_ADD_SELF');

    await t.redis.del(`student-add-coach:${sara.id}`);
    for (let i = 0; i < STUDENT_ADD_COACH_DAILY_LIMIT; i++) await addCoach('9999').expect(404);
    expect((await addCoach('5218').expect(429)).body.code).toBe('TOO_MANY_REQUESTS');
  });

  it('a parent sees every coach of the child and can message each of them', async () => {
    await addCoach('5218').expect(201);
    const parent = await makeParent(t, '09121700021');
    const code = (await post(sara, 'student/parent-link-code').expect(201)).body.code;
    await post(parent, 'parent/children', { code }).expect(201);

    const kids = (await get(parent, 'parent/children').expect(200)).body;
    expect(kids[0].coaches.map((c: { name: string }) => c.name)).toEqual(['علی رضایی', 'مریم کاظمی']);
    const dash = (await get(parent, `parent/children/${sara.id}/dashboard`).expect(200)).body;
    expect(dash.coaches.map((c: { id: string }) => c.id)).toEqual([ali.id, maryam.id]);

    const threads = (await get(parent, 'parent/messages/threads').expect(200)).body as { peerId: string }[];
    expect(threads.map((x) => x.peerId).sort()).toEqual([ali.id, maryam.id].sort());
    await post(parent, `parent/messages/threads/${ali.id}`, { body: 'سلام' }).expect(201);
    await post(parent, `parent/messages/threads/${maryam.id}`, { body: 'سلام' }).expect(201);
    expect((await get(maryam, 'coach/messages/threads').expect(200)).body[0]).toMatchObject({ peerId: parent.id });
    await post(maryam, `coach/messages/threads/${parent.id}`, { body: 'درود' }).expect(201);
  });

  describe('coach invites an existing student account', () => {
    const invite = (mobile: string, u: U = maryam) =>
      post(u, 'coach/students', { firstName: 'سارا', lastName: 'محمدی', mobile, nationalId: nationalIdFor(mobile), birthDate: '2012-04-12' });

    it('creates an invited link that grants nothing until the student accepts', async () => {
      const r = await invite('09121700011').expect(201);
      expect(r.body).toEqual({ id: sara.id, name: 'سارا محمدی', invited: true }); // the name the coach typed
      expect(await links().findOne({ studentId: new Types.ObjectId(sara.id), coachId: new Types.ObjectId(maryam.id) })).toMatchObject({
        status: 'invited', source: 'coach', invitedBy: new Types.ObjectId(maryam.id),
      });
      // Roles are never changed.
      const user = await t.mongo.collection('users').findOne({ _id: new Types.ObjectId(sara.id) });
      expect(user?.roles.map((x: { role: string }) => x.role)).toEqual(['student']);

      // Invited grants the coach nothing.
      expect(await rosterIds(maryam)).toEqual([]);
      await get(maryam, `coach/students/${sara.id}`).expect(404);
      await enroll(maryam, await newClass(maryam, 'کلاس مریم'), sara.id).expect(404);
      await get(maryam, `coach/students/${sara.id}/progress`).expect(404);
      await del(maryam, `coach/students/${sara.id}`).expect(404);
      expect((await get(sara, 'student/coaches').expect(200)).body).toHaveLength(1);
      expect((await invite('09121700011').expect(409)).body.code).toBe('ALREADY_INVITED');

      await eventually(async () => {
        const n = (await get(sara, 'notifications').expect(200)).body.items;
        expect(n.find((i: { type: string }) => i.type === 'coach_invited_student')).toMatchObject({ link: '/student/coaches' });
      });
      const invites = (await get(sara, 'student/coach-invites').expect(200)).body;
      expect(invites).toEqual([expect.objectContaining({ id: maryam.id, name: 'مریم کاظمی', coachCode: '5218' })]);

      await post(sara, `student/coach-invites/${maryam.id}/accept`).expect(200);
      expect(await rosterIds(maryam)).toEqual([sara.id]);
      expect((await get(sara, 'student/coach-invites').expect(200)).body).toEqual([]);
      expect((await get(sara, 'student/coaches').expect(200)).body).toHaveLength(2);
      await post(sara, `student/coach-invites/${maryam.id}/accept`).expect(404);
      expect((await invite('09121700011').expect(409)).body.code).toBe('ALREADY_YOUR_STUDENT');
    });

    it('declining deletes the invitation', async () => {
      await invite('09121700011').expect(201);
      await post(sara, `student/coach-invites/${maryam.id}/decline`).expect(204);
      expect(await links().countDocuments({ coachId: new Types.ObjectId(maryam.id) })).toBe(0);
      await post(sara, `student/coach-invites/${maryam.id}/decline`).expect(404);
      // An active link is not "declinable".
      await post(sara, `student/coach-invites/${ali.id}/decline`).expect(404);
      expect(await rosterIds(ali)).toEqual([sara.id]);
    });

    it('keeps HAS_ACCOUNT for an account without an approved student role', async () => {
      await makeParent(t, '09121700021');
      expect((await invite('09121700021').expect(409)).body.code).toBe('HAS_ACCOUNT');
      expect((await invite('09121700011', ali).expect(409)).body.code).toBe('ALREADY_YOUR_STUDENT');
    });
  });

  it('a coach removes a student: link gone, unenrolled from that coach’s classes only', async () => {
    await addCoach('5218').expect(201);
    const aliClass = await newClass(ali, 'کلاس علی');
    const maryamClass = await newClass(maryam, 'کلاس مریم');
    await enroll(ali, aliClass, sara.id).expect(200);
    await enroll(maryam, maryamClass, sara.id).expect(200);

    await del(ali, `coach/students/${sara.id}`).expect(204);
    expect(await rosterIds(ali)).toEqual([]);
    await get(ali, `coach/students/${sara.id}`).expect(404);
    expect((await get(ali, `coach/classes/${aliClass}`).expect(200)).body.students).toEqual([]);
    expect((await get(maryam, `coach/classes/${maryamClass}`).expect(200)).body.students.map((s: { id: string }) => s.id)).toEqual([sara.id]);
    expect((await get(sara, 'student/coaches').expect(200)).body.map((c: { id: string }) => c.id)).toEqual([maryam.id]);
    await del(ali, `coach/students/${sara.id}`).expect(404);
    await del(ali, 'coach/students/not-an-id').expect(404);
  });
});
