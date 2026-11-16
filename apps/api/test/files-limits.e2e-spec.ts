import { createTestApp, TestApp } from './test-app.js';
import { createUser, login, auth } from './helpers.js';
import { jpeg, mp4 } from './fixtures.js';
import { FilesService } from '../src/files/files.service.js';

describe('files: per-kind upload limits are enforced while receiving', () => {
  let t: TestApp;
  let token: string;
  beforeAll(async () => { t = await createTestApp(); });
  afterAll(async () => { await t.close(); vi.restoreAllMocks(); });
  beforeEach(async () => {
    await t.reset();
    await createUser(t, '09124567891');
    token = (await login(t, '09124567891')).token;
  });

  it('an oversized photo is cut off by the receiver, before any buffering reaches the service', async () => {
    const spy = vi.spyOn(FilesService.prototype, 'upload');
    const r = await t.http().post('/api/v1/files?kind=photo').set(auth(token)).attach('file', jpeg(6 * 1024 * 1024), 'b.jpg').expect(413);
    expect(r.body.code).toBe('FILE_TOO_LARGE');
    expect(r.body.message).toBe('حجم فایل حداکثر ۵ مگابایت است.');
    expect(spy).not.toHaveBeenCalled();
    spy.mockRestore();
  });

  it('an oversized document is cut off the same way', async () => {
    const spy = vi.spyOn(FilesService.prototype, 'upload');
    await t.http().post('/api/v1/files?kind=document').set(auth(token)).attach('file', jpeg(6 * 1024 * 1024), 'b.jpg').expect(413);
    expect(spy).not.toHaveBeenCalled();
    spy.mockRestore();
  });

  it('videos are received to disk, not held in memory', async () => {
    const spy = vi.spyOn(FilesService.prototype, 'upload');
    const r = await t.http().post('/api/v1/files?kind=video').set(auth(token)).attach('file', mp4(8 * 1024 * 1024), 'big.mp4').expect(201);
    expect(r.body).toMatchObject({ kind: 'video', mime: 'video/mp4', size: 8 * 1024 * 1024 });
    expect(spy).not.toHaveBeenCalled();
    spy.mockRestore();
  });

  it('an invalid kind is rejected before the body is read', async () => {
    const r = await t.http().post('/api/v1/files?kind=exe').set(auth(token)).attach('file', jpeg(), 'a.jpg').expect(400);
    expect(r.body.code).toBe('VALIDATION_ERROR');
  });
});
