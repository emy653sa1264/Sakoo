import { createTestApp, TestApp } from './test-app.js';
import { adminLogin, auth, newUser } from './helpers.js';
import { CLUB_180, createProClub, memberUnderReview } from './club-helpers.js';

describe('professional clubs catalog', () => {
  let t: TestApp;
  let admin: string;
  beforeAll(async () => { t = await createTestApp(); });
  afterAll(async () => { await t.close(); });
  beforeEach(async () => {
    await t.reset();
    admin = (await adminLogin(t)).token;
  });

  it('admin creates a club; the public lists and reads it without signing in', async () => {
    const club = await createProClub(t, admin);
    expect(club).toMatchObject({ slug: '180', fee: 490000, published: true, level: CLUB_180.level });
    const list = await t.http().get('/api/v1/professional-clubs').expect(200);
    expect(list.body).toHaveLength(1);
    expect(list.body[0]).toMatchObject({ slug: '180', title: CLUB_180.title, fee: 490000 });
    const one = await t.http().get('/api/v1/professional-clubs/180').expect(200);
    expect(one.body.requirements).toEqual(CLUB_180.requirements);
  });

  it('unpublished clubs are hidden from the public but visible to admin', async () => {
    await createProClub(t, admin, { slug: 'draft', certificatePrefix: 'SK-DR', published: false });
    expect((await t.http().get('/api/v1/professional-clubs').expect(200)).body).toHaveLength(0);
    const r = await t.http().get('/api/v1/professional-clubs/draft').expect(404);
    expect(r.body.code).toBe('CLUB_NOT_FOUND');
    const all = await t.http().get('/api/v1/admin/professional-clubs').set(auth(admin)).expect(200);
    expect(all.body).toHaveLength(1);
  });

  it('admin edits and publishes a club', async () => {
    const club = await createProClub(t, admin, { published: false });
    const r = await t.http().patch(`/api/v1/admin/professional-clubs/${club.id}`).set(auth(admin)).send({ fee: 550000, published: true }).expect(200);
    expect(r.body).toMatchObject({ fee: 550000, published: true });
    expect((await t.http().get('/api/v1/professional-clubs/180').expect(200)).body.fee).toBe(550000);
  });

  it('duplicate slug or certificate prefix → 409', async () => {
    await createProClub(t, admin);
    const a = await t.http().post('/api/v1/admin/professional-clubs').set(auth(admin)).send({ ...CLUB_180, certificatePrefix: 'SK-X' }).expect(409);
    expect(a.body.code).toBe('CLUB_SLUG_TAKEN');
    const b = await t.http().post('/api/v1/admin/professional-clubs').set(auth(admin)).send({ ...CLUB_180, slug: 'other' }).expect(409);
    expect(b.body.code).toBe('CERTIFICATE_PREFIX_TAKEN');
  });

  it('a certificate number follows SITE-CLUB-NATIONALID-JALALIYEAR and verifies in any letter case', async () => {
    const club = await createProClub(t, admin);
    await t.http().patch(`/api/v1/admin/professional-clubs/${club.id}`).set(auth(admin)).send({ certificatePrefix: 'SK-k180' }).expect(200);
    const user = await newUser(t, '09122222222');
    await t.mongo.collection('users').updateOne({ mobile: '09122222222' }, { $set: { nationalId: '2280455322' } });
    const m = await memberUnderReview(t, user);
    await t.http().post(`/api/v1/admin/club-memberships/${m.id}/review`).set(auth(admin)).send({ decision: 'approve' }).expect(200);
    const cert = await t.http().post(`/api/v1/admin/club-memberships/${m.id}/certificate`).set(auth(admin)).expect(201);
    expect(cert.body.code).toMatch(/^SK-k180-2280455322-14\d\d$/);
    for (const c of [cert.body.code, cert.body.code.toUpperCase(), cert.body.code.toLowerCase()]) {
      expect((await t.http().get(`/api/v1/verify/${c}`).expect(200)).body.valid ?? true).toBeTruthy();
    }
  });

  it('the certificate prefix can change until the club issues a certificate, then it is locked', async () => {
    const club = await createProClub(t, admin);
    const url = `/api/v1/admin/professional-clubs/${club.id}`;
    const fixed = await t.http().patch(url).set(auth(admin)).send({ certificatePrefix: 'SK-18' }).expect(200);
    expect(fixed.body).toMatchObject({ certificatePrefix: 'SK-18', prefixLocked: false });

    const user = await newUser(t, '09121111111');
    const m = await memberUnderReview(t, user);
    await t.http().post(`/api/v1/admin/club-memberships/${m.id}/review`).set(auth(admin)).send({ decision: 'approve' }).expect(200);
    const cert = await t.http().post(`/api/v1/admin/club-memberships/${m.id}/certificate`).set(auth(admin)).expect(201);
    expect(cert.body.code).toMatch(/^SK-18-\d{4}$/);

    const all = await t.http().get('/api/v1/admin/professional-clubs').set(auth(admin)).expect(200);
    expect(all.body[0]).toMatchObject({ id: club.id, prefixLocked: true });
    const locked = await t.http().patch(url).set(auth(admin)).send({ certificatePrefix: 'SK-19' }).expect(409);
    expect(locked.body.code).toBe('CERTIFICATE_PREFIX_LOCKED');
    // Re-sending the same prefix and editing other fields still works.
    const ok = await t.http().patch(url).set(auth(admin)).send({ certificatePrefix: 'SK-18', fee: 1000 }).expect(200);
    expect(ok.body).toMatchObject({ certificatePrefix: 'SK-18', fee: 1000, prefixLocked: true });
  });

  it('invalid input → 400', async () => {
    const r = await t.http().post('/api/v1/admin/professional-clubs').set(auth(admin)).send({ ...CLUB_180, fee: -5 }).expect(400);
    expect(r.body.code).toBe('VALIDATION_ERROR');
  });

  it('patching an unknown id → 404', async () => {
    await t.http().patch('/api/v1/admin/professional-clubs/nope').set(auth(admin)).send({ fee: 1 }).expect(404);
  });

  it('non-admins cannot manage clubs', async () => {
    const user = await newUser(t, '09121111111');
    await t.http().get('/api/v1/admin/professional-clubs').set(auth(user)).expect(403);
    await t.http().post('/api/v1/admin/professional-clubs').set(auth(user)).send(CLUB_180).expect(403);
    await t.http().post('/api/v1/admin/professional-clubs').send(CLUB_180).expect(401);
  });
});
