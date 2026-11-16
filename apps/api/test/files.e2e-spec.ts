import { createTestApp, TestApp } from './test-app.js';
import { createUser, login, adminLogin } from './helpers.js';
import { jpeg, png, pdf, fakePdf } from './fixtures.js';

describe('files', () => {
  let t: TestApp;
  let token: string;
  beforeAll(async () => { t = await createTestApp(); });
  afterAll(async () => { await t.close(); });
  beforeEach(async () => {
    await t.reset();
    await createUser(t, '09124567890');
    token = (await login(t, '09124567890')).token;
  });

  const upload = (kind: string, buf: Buffer, name: string, auth = token) =>
    t.http().post(`/api/v1/files?kind=${kind}`).set('Authorization', `Bearer ${auth}`).attach('file', buf, name);

  it('uploads a jpg photo and the owner can download it', async () => {
    const res = await upload('photo', jpeg(), 'me.jpg').expect(201);
    expect(res.body).toMatchObject({ mime: 'image/jpeg', originalName: 'me.jpg' });
    const dl = await t.http().get(`/api/v1/files/${res.body.id}`).set('Authorization', `Bearer ${token}`).expect(200);
    expect(dl.headers['content-type']).toContain('image/jpeg');
  });

  it('accepts png photo and pdf document', async () => {
    await upload('photo', png(), 'me.png').expect(201);
    const r = await upload('document', pdf(), 'cert.pdf').expect(201);
    expect(r.body.mime).toBe('application/pdf');
  });

  it('pdf is not a valid photo → 415', async () => {
    const r = await upload('photo', pdf(), 'x.pdf').expect(415);
    expect(r.body.code).toBe('UNSUPPORTED_FILE');
  });

  it('renamed executable → 415', async () => {
    const r = await upload('document', fakePdf(), 'cert.pdf').expect(415);
    expect(r.body.code).toBe('UNSUPPORTED_FILE');
  });

  it('over 5 MB → 413', async () => {
    const r = await upload('document', jpeg(6 * 1024 * 1024), 'big.jpg').expect(413);
    expect(r.body.code).toBe('FILE_TOO_LARGE');
  });

  it('unknown kind → 400', async () => {
    await upload('audio', jpeg(), 'a.jpg').expect(400);
  });

  it('other users cannot download; super admin can', async () => {
    const { body } = await upload('photo', jpeg(), 'me.jpg').expect(201);
    await createUser(t, '09125555555');
    const other = await login(t, '09125555555');
    const r = await t.http().get(`/api/v1/files/${body.id}`).set('Authorization', `Bearer ${other.token}`).expect(403);
    expect(r.body.code).toBe('FORBIDDEN');
    const admin = await adminLogin(t);
    await t.http().get(`/api/v1/files/${body.id}`).set('Authorization', `Bearer ${admin.token}`).expect(200);
  });

  it('malformed id → 404', async () => {
    await t.http().get('/api/v1/files/not-an-id').set('Authorization', `Bearer ${token}`).expect(404);
  });
});
