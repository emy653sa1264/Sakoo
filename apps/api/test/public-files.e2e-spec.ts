import { createTestApp, TestApp } from './test-app.js';
import { newUser, uploadFile } from './helpers.js';
import { FilesService } from '../src/files/files.service.js';
import { Types } from 'mongoose';

describe('GET /public/files/:id (no token, public files only)', () => {
  let t: TestApp;
  let user: string;
  beforeAll(async () => { t = await createTestApp(); });
  afterAll(async () => { await t.close(); });
  beforeEach(async () => {
    await t.reset();
    user = await newUser(t, '09121600001');
  });

  it('serves a published photo without a token, with nosniff and cache headers', async () => {
    const id = await uploadFile(t, user, 'photo');
    await t.app.get(FilesService).publishPhotos([id]);
    const r = await t.http().get(`/api/v1/public/files/${id}`).expect(200);
    expect(r.headers['content-type']).toBe('image/jpeg');
    expect(r.headers['x-content-type-options']).toBe('nosniff');
    expect(r.headers['cache-control']).toBe('public, max-age=86400');
    expect(r.headers['content-disposition']).toMatch(/^inline/);
    expect(r.headers['cross-origin-resource-policy']).toBe('same-site');
    expect(r.body.length).toBeGreaterThan(0);
  });

  it('a private file, an unknown id or a malformed id is 404 (never 403, nothing leaks)', async () => {
    const photo = await uploadFile(t, user, 'photo');
    const doc = await uploadFile(t, user, 'document');
    for (const id of [photo, doc, String(new Types.ObjectId()), 'nope']) {
      const r = await t.http().get(`/api/v1/public/files/${id}`).expect(404);
      expect(r.body.code).toBe('FILE_NOT_FOUND');
    }
  });
});
