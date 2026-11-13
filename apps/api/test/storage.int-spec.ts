import { randomUUID } from 'node:crypto';
import { Logger } from '@nestjs/common';
import { createS3Client, StorageService } from '../src/storage/storage.service';
import type { Env } from '../src/config/env';
import { loadEnv } from '../src/config/env';
import { loadTestEnv } from './helpers/env';

// Real MinIO (override port from the git-ignored .env). Every object lives under a unique itest/{uuid}/ prefix
// and only objects this run created are deleted; the bucket itself is never emptied or removed.
loadTestEnv();

const JPEG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]), Buffer.from('JFIF\0'), Buffer.alloc(40, 1)]);
const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(40, 2)]);
const PDF = Buffer.from('%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n');

async function reachable(endpoint: string): Promise<boolean> {
  try {
    const r = await fetch(`${endpoint}/minio/health/live`, { signal: AbortSignal.timeout(8000) });
    return r.status < 500;
  } catch {
    return false;
  }
}

describe('StorageService against real MinIO', () => {
  const prefix = `itest/${randomUUID()}/`;
  const created: string[] = [];
  let env: Env;
  let svc: StorageService;
  let up = false;

  beforeAll(async () => {
    env = loadEnv(process.env);
    up = await reachable(env.S3_ENDPOINT);
    if (!up) {
      // eslint-disable-next-line no-console
      console.error('!!! storage.int-spec SKIPPED: S3 endpoint is unreachable !!!');
      return;
    }
    svc = new StorageService(env, createS3Client(env));
    await svc.ensureBucket();
  });

  afterAll(async () => {
    if (!up) return;
    for (const key of created) {
      if (key.startsWith(prefix)) await svc.delete(key);
    }
  });

  const run = (name: string, fn: () => Promise<void>) =>
    it(name, async () => {
      if (!up) return;
      await fn();
    });

  const newKey = (ext: string) => {
    const k = `${prefix}${randomUUID()}.${ext}`;
    created.push(k);
    return k;
  };

  async function post(
    target: { url: string; fields: Record<string, string> },
    body: Buffer,
    override: Record<string, string | null> = {},
  ): Promise<Response> {
    const form = new FormData();
    for (const [k, v] of Object.entries({ ...target.fields, ...override })) if (v !== null) form.append(k, v);
    form.append('file', new Blob([new Uint8Array(body)]), 'upload.bin'); // file part LAST
    return fetch(target.url, { method: 'POST', body: form });
  }

  it.each([
    ['jpg', 'image/jpeg', JPEG],
    ['png', 'image/png', PNG],
    ['pdf', 'application/pdf', PDF],
  ] as const)('uploads %s via presigned POST; head size and sniff match', async (ext, mime, body) => {
    if (!up) return;
    const key = newKey(ext);
    const t = await svc.createUploadTarget(key, { maxBytes: 1024, contentType: mime });
    const res = await post(t, body);
    expect(res.status).toBe(204);
    expect(await svc.head(key)).toMatchObject({ size: body.length, contentType: mime });
    expect(await svc.sniff(key)).toEqual({ mime, ext });
  });

  run('a .jpg-named text body sniffs to null', async () => {
    const key = newKey('jpg');
    const t = await svc.createUploadTarget(key, { maxBytes: 1024, contentType: 'image/jpeg' });
    expect((await post(t, Buffer.from('<html><script>alert(1)</script></html>'))).status).toBe(204);
    expect(await svc.sniff(key)).toBeNull();
  });

  run('an oversize body is rejected by the presigned policy', async () => {
    const key = newKey('jpg');
    const t = await svc.createUploadTarget(key, { maxBytes: 100, contentType: 'image/jpeg' });
    const res = await post(t, Buffer.concat([JPEG, Buffer.alloc(200)]));
    expect(res.status).toBeGreaterThanOrEqual(400);
    expect(res.status).toBeLessThan(500);
    expect(await svc.head(key)).toBeNull();
  });

  run('an empty body is rejected (size range starts at 1)', async () => {
    const key = newKey('jpg');
    const t = await svc.createUploadTarget(key, { maxBytes: 100, contentType: 'image/jpeg' });
    const res = await post(t, Buffer.alloc(0));
    expect(res.status).toBeGreaterThanOrEqual(400);
    expect(await svc.head(key)).toBeNull();
  });

  run('a wrong Content-Type is rejected', async () => {
    const key = newKey('jpg');
    const t = await svc.createUploadTarget(key, { maxBytes: 1024, contentType: 'image/jpeg' });
    const res = await post(t, JPEG, { 'Content-Type': 'text/html' });
    expect(res.status).toBeGreaterThanOrEqual(400);
    expect(res.status).toBeLessThan(500);
    expect(await svc.head(key)).toBeNull();
  });

  run('a missing Content-Type field is rejected', async () => {
    const key = newKey('jpg');
    const t = await svc.createUploadTarget(key, { maxBytes: 1024, contentType: 'image/jpeg' });
    const res = await post(t, JPEG, { 'Content-Type': null });
    expect(res.status).toBeGreaterThanOrEqual(400);
    expect(res.status).toBeLessThan(500);
    expect(await svc.head(key)).toBeNull();
  });

  run('an expired target is rejected', async () => {
    const key = newKey('jpg');
    const t = await svc.createUploadTarget(key, { maxBytes: 1024, contentType: 'image/jpeg', expiresSeconds: 1 });
    await new Promise((r) => setTimeout(r, 2500));
    const res = await post(t, JPEG);
    expect(res.status).toBeGreaterThanOrEqual(400);
    expect(res.status).toBeLessThan(500);
    expect(await svc.head(key)).toBeNull();
  });

  run('a key outside the signed key condition is rejected', async () => {
    const key = newKey('jpg');
    const other = newKey('jpg');
    const t = await svc.createUploadTarget(key, { maxBytes: 1024, contentType: 'image/jpeg' });
    const res = await post(t, JPEG, { key: other });
    expect(res.status).toBeGreaterThanOrEqual(400);
    expect(res.status).toBeLessThan(500);
    expect(await svc.head(other)).toBeNull();
  });

  run('unsigned GET is 403; signed GET works with attachment disposition and forced type', async () => {
    const key = newKey('jpg');
    const t = await svc.createUploadTarget(key, { maxBytes: 1024, contentType: 'image/jpeg' });
    expect((await post(t, JPEG)).status).toBe(204);

    const unsigned = await fetch(`${env.S3_ENDPOINT}/${env.S3_BUCKET}/${key}`);
    expect(unsigned.status).toBe(403);
    const unsignedBucket = await fetch(`${env.S3_ENDPOINT}/${env.S3_BUCKET}/`);
    expect(unsignedBucket.status).toBe(403);

    const url = await svc.createDownloadUrl(key, 60, 'کارت "ملی"\r\n.jpg');
    const res = await fetch(url);
    expect(res.status).toBe(200);
    expect(res.headers.get('content-disposition')).toMatch(/^attachment; filename\*=UTF-8''/);
    expect(res.headers.get('content-type')).toBe('image/jpeg');
    expect(Buffer.from(await res.arrayBuffer()).equals(JPEG)).toBe(true);
  });

  run('delete removes the object, is idempotent, and head then returns null', async () => {
    const key = newKey('png');
    const t = await svc.createUploadTarget(key, { maxBytes: 1024, contentType: 'image/png' });
    expect((await post(t, PNG)).status).toBe(204);
    expect(await svc.head(key)).not.toBeNull();
    await svc.delete(key);
    expect(await svc.head(key)).toBeNull();
    await expect(svc.delete(key)).resolves.toBeUndefined();
    expect(await svc.sniff(key)).toBeNull();
  });

  run('ensureBucket is idempotent', async () => {
    await expect(svc.ensureBucket()).resolves.toBeUndefined();
    await expect(new StorageService(env, createS3Client(env)).ensureBucket()).resolves.toBeUndefined();
  });

  it('maps an unreachable endpoint to 503 within the time-box', async () => {
    const dead = new StorageService(
      { ...env, S3_ENDPOINT: 'http://127.0.0.1:1' } as Env,
      createS3Client({ ...env, S3_ENDPOINT: 'http://127.0.0.1:1' }),
    );
    const quiet = jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    const t0 = Date.now();
    await expect(dead.head('x')).rejects.toMatchObject({ status: 503 });
    expect(Date.now() - t0).toBeLessThan(5000);
    quiet.mockRestore();
  });
});
