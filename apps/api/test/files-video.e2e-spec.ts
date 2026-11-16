import { createTestApp, TestApp } from './test-app.js';
import { createUser, login, adminLogin, auth } from './helpers.js';
import { jpeg, mp4, webm } from './fixtures.js';

describe('files: video kind', () => {
  let t: TestApp;
  let token: string;
  beforeAll(async () => { t = await createTestApp(); });
  afterAll(async () => { await t.close(); });
  beforeEach(async () => {
    await t.reset();
    await createUser(t, '09124567890');
    token = (await login(t, '09124567890')).token;
  });

  const upload = (buf: Buffer, name: string, tk = token) =>
    t.http().post('/api/v1/files?kind=video').set(auth(tk)).attach('file', buf, name);

  it('accepts mp4, webm and mov', async () => {
    const a = await upload(mp4(), 'split.mp4').expect(201);
    expect(a.body).toMatchObject({ kind: 'video', mime: 'video/mp4' });
    const b = await upload(webm(), 'split.webm').expect(201);
    expect(b.body.mime).toBe('video/webm');
    const c = await upload(mp4(4096, 'qt  '), 'split.mov').expect(201);
    expect(c.body.mime).toBe('video/quicktime');
  });

  it('a jpeg renamed to mp4 → 415', async () => {
    const r = await upload(jpeg(), 'fake.mp4').expect(415);
    expect(r.body.code).toBe('UNSUPPORTED_FILE');
  });

  it('a video is not a valid photo', async () => {
    const r = await t.http().post('/api/v1/files?kind=photo').set(auth(token)).attach('file', mp4(), 'v.mp4').expect(415);
    expect(r.body.code).toBe('UNSUPPORTED_FILE');
  });

  it('videos may exceed 5 MB, photos may not', async () => {
    await upload(mp4(8 * 1024 * 1024), 'big.mp4').expect(201);
    const r = await t.http().post('/api/v1/files?kind=photo').set(auth(token)).attach('file', jpeg(6 * 1024 * 1024), 'b.jpg').expect(413);
    expect(r.body.code).toBe('FILE_TOO_LARGE');
  });

  it('over 100 MB → 413 FILE_TOO_LARGE', async () => {
    const r = await upload(mp4(100 * 1024 * 1024 + 10), 'huge.mp4').expect(413);
    expect(r.body.code).toBe('FILE_TOO_LARGE');
  });

  it('only owner and super admin can stream a video', async () => {
    const { body } = await upload(mp4(), 'split.mp4').expect(201);
    const dl = await t.http().get(`/api/v1/files/${body.id}`).set(auth(token)).expect(200);
    expect(dl.headers['content-type']).toContain('video/mp4');
    await createUser(t, '09125555555');
    const other = await login(t, '09125555555');
    await t.http().get(`/api/v1/files/${body.id}`).set(auth(other.token)).expect(403);
    const admin = await adminLogin(t);
    await t.http().get(`/api/v1/files/${body.id}`).set(auth(admin.token)).expect(200);
  });
});
