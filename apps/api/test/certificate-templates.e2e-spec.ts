import { createTestApp, TestApp } from './test-app.js';
import { adminLogin, auth, newUser, uploadFile } from './helpers.js';
import { createProClub, memberUnderReview } from './club-helpers.js';

const T = '/api/v1/admin/certificate-templates';
const INDICATORS = [
  { key: 'juggles', label: 'تعداد روپایی موفق', type: 'number', unit: 'بار', order: 0 },
  { key: 'camera_angle', label: 'زاویهٔ دوربین', type: 'angle', unit: 'درجه', order: 1 },
  { key: 'note', label: 'توضیح داور', type: 'text', order: 2 },
];

describe('certificate templates', () => {
  let t: TestApp;
  let admin: string;
  let clubId: string;
  beforeAll(async () => { t = await createTestApp(); });
  afterAll(async () => { await t.close(); });
  beforeEach(async () => {
    await t.reset();
    admin = (await adminLogin(t)).token;
    clubId = (await createProClub(t, admin)).id;
  });

  const make = (over: Record<string, unknown> = {}) =>
    t.http().post(T).set(auth(admin)).send({ clubId, disciplineId: 'taekwondo', indicators: INDICATORS, primaryColor: '#0F5132', preset: 'royal', ...over });

  it('admin creates, lists, edits and deletes a template (indicators sorted by order)', async () => {
    const created = await make().expect(201);
    expect(created.body).toMatchObject({ clubId, disciplineId: 'taekwondo', disciplineName: 'تکواندو', preset: 'royal', primaryColor: '#0F5132' });
    expect(created.body.indicators).toHaveLength(3);

    const list = await t.http().get(`${T}?clubId=${clubId}`).set(auth(admin)).expect(200);
    expect(list.body).toHaveLength(1);
    expect((await t.http().get(`${T}?clubId=${clubId}&disciplineId=wushu`).set(auth(admin)).expect(200)).body).toHaveLength(0);

    const patched = await t.http().patch(`${T}/${created.body.id}`).set(auth(admin))
      .send({ indicators: [{ key: 'b', label: 'دوم', type: 'number', order: 5 }, { key: 'a', label: 'اول', type: 'number', order: 1 }], heading: 'عنوان تازه' })
      .expect(200);
    expect(patched.body.indicators.map((i: { key: string }) => i.key)).toEqual(['a', 'b']);
    expect(patched.body.heading).toBe('عنوان تازه');

    await t.http().delete(`${T}/${created.body.id}`).set(auth(admin)).expect(200);
    await t.http().delete(`${T}/${created.body.id}`).set(auth(admin)).expect(404);
    expect((await t.http().get(T).set(auth(admin)).expect(200)).body).toHaveLength(0);
  });

  it('is super_admin only', async () => {
    const user = await newUser(t, '09121111111');
    await t.http().get(T).set(auth(user)).expect(403);
    await t.http().post(T).set(auth(user)).send({ clubId, disciplineId: 'taekwondo' }).expect(403);
    await t.http().get(T).expect(401);
  });

  it('validates: one template per club+discipline, unknown club/discipline, bad colours, duplicate keys', async () => {
    await make().expect(201);
    expect((await make().expect(409)).body.code).toBe('CERTIFICATE_TEMPLATE_EXISTS');
    await make({ disciplineId: 'nope' }).expect(400);
    await make({ disciplineId: 'wushu', clubId: '64b000000000000000000000' }).expect(404);
    await make({ disciplineId: 'wushu', primaryColor: 'red' }).expect(400);
    await make({ disciplineId: 'wushu', indicators: [INDICATORS[0], INDICATORS[0]] }).expect(400);
    await make({ disciplineId: 'wushu', indicators: [{ key: 'Bad Key', label: 'ab', type: 'number', order: 0 }] }).expect(400);
    await make({ disciplineId: 'wushu', logoFileId: '64b000000000000000000000' }).expect(400);
  });

  it('a photo logo is accepted and published for the public verify page', async () => {
    const photo = await uploadFile(t, admin, 'photo');
    const r = await make({ logoFileId: photo }).expect(201);
    expect(r.body.logoFileId).toBe(photo);
    await t.http().get(`/api/v1/public/files/${photo}`).expect(200);
  });

  async function approvedMember() {
    const user = await newUser(t, '09121111111');
    const m = await memberUnderReview(t, user);
    await t.http().post(`/api/v1/admin/club-memberships/${m.id}/review`).set(auth(admin)).send({ decision: 'approve' }).expect(200);
    return { user, id: m.id };
  }

  it('issue snapshots theme + typed indicator values; later template edits and deletion do not change it', async () => {
    const tpl = (await make().expect(201)).body;
    const { user, id } = await approvedMember();
    const bad = await t.http().post(`/api/v1/admin/club-memberships/${id}/certificate`).set(auth(admin)).send({ indicatorValues: { camera_angle: 400 } }).expect(400);
    expect(bad.body.message).toContain('زاویهٔ دوربین');
    await t.http().post(`/api/v1/admin/club-memberships/${id}/certificate`).set(auth(admin)).send({ indicatorValues: { ghost: 1 } }).expect(400);
    await t.http().post(`/api/v1/admin/club-memberships/${id}/certificate`).set(auth(admin)).send({ indicatorValues: { juggles: 'abc' } }).expect(400);

    const cert = await t.http().post(`/api/v1/admin/club-memberships/${id}/certificate`).set(auth(admin))
      .send({ indicatorValues: { juggles: '۱۲۰', camera_angle: 45, note: ' پایدار ' } }).expect(201);
    expect(cert.body.theme).toMatchObject({ preset: 'royal', primaryColor: '#0F5132' });
    expect(cert.body.indicators).toEqual([
      { key: 'juggles', label: 'تعداد روپایی موفق', type: 'number', unit: 'بار', value: 120 },
      { key: 'camera_angle', label: 'زاویهٔ دوربین', type: 'angle', unit: 'درجه', value: 45 },
      { key: 'note', label: 'توضیح داور', type: 'text', value: 'پایدار' },
    ]);

    await t.http().patch(`${T}/${tpl.id}`).set(auth(admin)).send({ primaryColor: '#000000', indicators: [] }).expect(200);
    await t.http().delete(`${T}/${tpl.id}`).set(auth(admin)).expect(200);

    const mine = await t.http().get(`/api/v1/certificates/${cert.body.code}`).set(auth(user)).expect(200);
    expect(mine.body.theme.primaryColor).toBe('#0F5132');
    expect(mine.body.indicators).toHaveLength(3);

    const pub = await t.http().get(`/api/v1/verify/${cert.body.code}`).expect(200);
    expect(pub.body.indicators.map((i: { key: string; value: unknown }) => [i.key, i.value])).toEqual([['juggles', 120], ['camera_angle', 45], ['note', 'پایدار']]);
    expect(JSON.stringify(pub.body)).not.toMatch(/09121111111|userId/);
  });

  it('no template: the certificate issues as before, without theme or indicators; values are rejected', async () => {
    const { user, id } = await approvedMember();
    await t.http().post(`/api/v1/admin/club-memberships/${id}/certificate`).set(auth(admin)).send({ indicatorValues: { juggles: 3 } }).expect(400);
    const cert = await t.http().post(`/api/v1/admin/club-memberships/${id}/certificate`).set(auth(admin)).expect(201);
    expect(cert.body.theme).toBeUndefined();
    expect(cert.body.indicators).toBeUndefined();
    const pub = await t.http().get(`/api/v1/verify/${cert.body.code}`).expect(200);
    expect(pub.body.indicators).toBeUndefined();
    await t.http().get('/api/v1/me/certificates').set(auth(user)).expect(200);
  });

  it('indicator values are optional: omitted ones are left off the certificate', async () => {
    await make().expect(201);
    const { id } = await approvedMember();
    const cert = await t.http().post(`/api/v1/admin/club-memberships/${id}/certificate`).set(auth(admin)).send({ indicatorValues: { juggles: 7 } }).expect(201);
    expect(cert.body.indicators).toEqual([{ key: 'juggles', label: 'تعداد روپایی موفق', type: 'number', unit: 'بار', value: 7 }]);
  });
});
