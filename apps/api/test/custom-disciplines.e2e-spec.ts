import { createTestApp, TestApp } from './test-app.js';
import { adminLogin, auth, coachInput, newUser } from './helpers.js';
import { DISCIPLINE_SUGGESTIONS_PER_DAY } from '../src/reference/reference.service.js';

/** «رشتهٔ من در فهرست نیست»: applicants add their own sport; it goes public when an admin approves the application. */
describe('custom disciplines', () => {
  let t: TestApp;
  let user: string;
  beforeAll(async () => {
    t = await createTestApp();
  });
  afterAll(async () => {
    await t.close();
  });
  beforeEach(async () => {
    await t.reset();
    user = await newUser(t, '09120000701');
  });

  const suggest = (name: string, token = user) => t.http().post('/api/v1/reference/disciplines').set(auth(token)).send({ name });
  const publicList = async () => (await t.http().get('/api/v1/reference/disciplines').expect(200)).body as { id: string; name: string }[];

  it('a suggestion is usable in the suggester’s own application but stays off the public list until approved', async () => {
    const s = await suggest('پارکور').expect(201);
    expect(s.body).toMatchObject({ name: 'پارکور', pending: true });
    expect((await publicList()).map((d) => d.name)).not.toContain('پارکور');

    const app = await t.http()
      .post('/api/v1/registrations')
      .set(auth(user))
      .send(await coachInput(t, user, { disciplines: ['taekwondo', s.body.id] }))
      .expect(201);

    // Another applicant cannot use someone else's pending suggestion.
    const other = await newUser(t, '09120000702');
    const r = await t.http().post('/api/v1/registrations').set(auth(other)).send(await coachInput(t, other, { disciplines: [s.body.id] })).expect(422);
    expect(r.body.code).toBe('INVALID_DISCIPLINE');

    // The admin sees it flagged as new, and approving the application publishes it.
    const admin = (await adminLogin(t)).token;
    const detail = await t.http().get(`/api/v1/admin/registrations/${app.body.id}`).set(auth(admin)).expect(200);
    expect(JSON.stringify(detail.body)).toContain('پارکور (پیشنهاد جدید)');
    await t.http().post(`/api/v1/admin/registrations/${app.body.id}/approve`).set(auth(admin)).expect(200);
    expect((await publicList()).find((d) => d.id === s.body.id)?.name).toBe('پارکور');
  });

  it('a second person suggesting the same pending sport can use it too (no name squatting)', async () => {
    const first = await suggest('شنای باله').expect(201);
    const other = await newUser(t, '09120000703');
    const second = await suggest('شنای  باله', other).expect(201);
    expect(second.body).toEqual(first.body);
    await t.http().post('/api/v1/registrations').set(auth(other)).send(await coachInput(t, other, { disciplines: [second.body.id] })).expect(201);
  });

  it('matches existing sports despite spacing, ZWNJ or Arabic letters instead of creating duplicates', async () => {
    const a = await suggest('  تكواندو ').expect(201);
    expect(a.body).toEqual({ id: 'taekwondo', name: 'تکواندو', pending: false });
    const b = await suggest('کونگ فو').expect(201);
    expect(b.body.id).toBe('kungfu');
    const c = await suggest('پارکور').expect(201);
    const d = await suggest('پارکـور').expect(201); // tatweel
    expect(d.body.id).toBe(c.body.id);
  });

  it('validates the name and requires sign-in', async () => {
    for (const bad of ['ا', '12345', 'a'.repeat(41), '<b>x</b>']) {
      expect((await suggest(bad).expect(400)).body.code).toBe('VALIDATION_ERROR');
    }
    await t.http().post('/api/v1/reference/disciplines').send({ name: 'پارکور' }).expect(401);
  });

  it(`allows ${DISCIPLINE_SUGGESTIONS_PER_DAY} new suggestions a day per user`, async () => {
    // Fresh names every run: saved suggestions are loaded into the service's cache when the app starts.
    const letters = 'ابپتثجچحخدذرزژسشصضطظعغفقکگلمنوهی';
    const word = () => Array.from({ length: 6 }, () => letters[Math.floor(Math.random() * letters.length)]).join('');
    const names = Array.from({ length: DISCIPLINE_SUGGESTIONS_PER_DAY + 1 }, word);
    for (const n of names.slice(0, DISCIPLINE_SUGGESTIONS_PER_DAY)) await suggest(n).expect(201);
    expect((await suggest(names[DISCIPLINE_SUGGESTIONS_PER_DAY]).expect(429)).body.code).toBe('TOO_MANY_REQUESTS');
    // Picking an existing sport never counts.
    await suggest('تکواندو').expect(201);
  });
});
