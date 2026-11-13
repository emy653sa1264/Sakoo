import { Logger } from '@nestjs/common';
import { GetObjectCommand, HeadObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { Readable } from 'node:stream';
import { sniffBuffer } from '../src/storage/sniff';
import { contentDisposition, createS3Client, StorageService } from '../src/storage/storage.service';
import type { Env } from '../src/config/env';

const UID = 'a1b2c3d4e5f6a1b2c3d4e5f6';
const U1 = '0b9a3c1e-5d2f-4a77-9c10-3e8f6a2b7d41';
const KEY = `docs/${UID}/${U1}.jpg`;
const env = {
  S3_ENDPOINT: 'http://s3.invalid:9',
  S3_ACCESS_KEY: 'dummy-access',
  S3_SECRET_KEY: 'dummy-secret-xyz',
  S3_BUCKET: 'test-bucket',
  S3_REGION: 'us-east-1',
  S3_FORCE_PATH_STYLE: true,
} as Env;

type Sender = (cmd: { constructor: { name: string }; input: Record<string, unknown> }) => Promise<unknown>;

function make(handler: Sender = async () => ({})) {
  const client: S3Client = createS3Client(env);
  const send = jest.spyOn(client, 'send').mockImplementation(handler as never);
  return { svc: new StorageService(env, client), send, client };
}

const named = (name: string, status?: number, message = 'boom') =>
  Object.assign(new Error(message), { name, $metadata: { httpStatusCode: status } });

const policyOf = (fields: Record<string, string>) =>
  JSON.parse(Buffer.from(fields.Policy, 'base64').toString('utf8')) as { expiration: string; conditions: unknown[] };

describe('StorageService.newObjectKey / assertOwnKey', () => {
  it('builds docs/{userId}/{uuid}.{ext}', () => {
    const k = StorageService.newObjectKey(UID, 'jpg');
    expect(k).toMatch(new RegExp(`^docs/${UID}/[0-9a-f-]{36}\\.jpg$`));
    expect(StorageService.newObjectKey(UID, 'pdf')).not.toBe(StorageService.newObjectKey(UID, 'pdf'));
  });
  it.each(['', 'abc', 'A1B2C3D4E5F6A1B2C3D4E5F6', '../../etc/passwd', `${UID}/x`, `${UID}0`])('rejects user id %p', (id) => {
    expect(() => StorageService.newObjectKey(id, 'jpg')).toThrow();
  });
  it.each(['svg', 'html', 'JPG', 'jpeg', '', 'jpg/../x', 'constructor', '__proto__'])('rejects ext %p', (ext) => {
    expect(() => StorageService.newObjectKey(UID, ext)).toThrow();
  });
  it('assertOwnKey accepts own prefix only', () => {
    expect(() => StorageService.assertOwnKey(KEY, UID)).not.toThrow();
    expect(() => StorageService.assertOwnKey(`docs/${'b'.repeat(24)}/${U1}.jpg`, UID)).toThrow();
    expect(() => StorageService.assertOwnKey(`docs/${UID}/../${'b'.repeat(24)}/${U1}.jpg`, UID)).toThrow();
    expect(() => StorageService.assertOwnKey(`docs/${UID}x/${U1}.jpg`, UID)).toThrow();
    expect(() => StorageService.assertOwnKey(`itest/docs/${UID}/${U1}.jpg`, UID)).toThrow();
    // full shape: arbitrary names / extensions under the own prefix are rejected
    expect(() => StorageService.assertOwnKey(`docs/${UID}/a.jpg`, UID)).toThrow();
    expect(() => StorageService.assertOwnKey(`docs/${UID}/${U1}.html`, UID)).toThrow();
    expect(() => StorageService.assertOwnKey(`docs/${UID}/${U1}.jpg/x`, UID)).toThrow();
  });
  it('final keys: docs/{uid}/final/{uuid}.{ext}, distinct shape, still strictly owner-checked', () => {
    const f = StorageService.newObjectKey(UID, 'png', true);
    expect(f).toMatch(new RegExp(`^docs/${UID}/final/[0-9a-f-]{36}\.png$`));
    expect(StorageService.isFinalKey(f)).toBe(true);
    expect(StorageService.isFinalKey(KEY)).toBe(false);
    expect(() => StorageService.assertOwnKey(f, UID)).not.toThrow();
    expect(() => StorageService.assertOwnKey(f, 'b'.repeat(24))).toThrow();
    expect(() => StorageService.assertOwnKey(`docs/${UID}/final/final/${U1}.jpg`, UID)).toThrow();
    expect(() => StorageService.assertOwnKey(`docs/${UID}/finalx/${U1}.jpg`, UID)).toThrow();
  });
  it('a final key can never be used as an upload target', async () => {
    const { svc } = make(async () => ({}));
    await expect(svc.createUploadTarget(StorageService.newObjectKey(UID, 'jpg', true), { maxBytes: 10, contentType: 'image/jpeg' })).rejects.toThrow();
  });
  it('assertOwnPrefix checks the prefix only', () => {
    expect(() => StorageService.assertOwnPrefix(`docs/${UID}/anything`, UID)).not.toThrow();
    expect(() => StorageService.assertOwnPrefix(`docs/${'b'.repeat(24)}/x`, UID)).toThrow();
  });
});

describe('createUploadTarget', () => {
  it('signs exact content-type, size range >= 1, exact key and bucket, expiry <= 300', async () => {
    const { svc } = make();
    const key = KEY;
    const t = await svc.createUploadTarget(key, { maxBytes: 1000, contentType: 'image/jpeg', expiresSeconds: 9999 });
    expect(t.url).toContain('test-bucket');
    const p = policyOf(t.fields);
    expect(p.conditions).toEqual(expect.arrayContaining([['content-length-range', 1, 1000]]));
    expect(p.conditions).toEqual(expect.arrayContaining([{ 'Content-Type': 'image/jpeg' }]));
    expect(p.conditions).toEqual(expect.arrayContaining([{ key }, { bucket: 'test-bucket' }]));
    const secs = (Date.parse(p.expiration) - Date.now()) / 1000;
    expect(secs).toBeGreaterThan(0);
    expect(secs).toBeLessThanOrEqual(301);
    expect(t.fields['Content-Type']).toBe('image/jpeg');
  });
  it('rejects non-positive maxBytes', async () => {
    const { svc } = make();
    await expect(svc.createUploadTarget(KEY, { maxBytes: 0, contentType: 'image/jpeg' })).rejects.toThrow();
  });
  it('rejects a non-allow-listed content type, a mismatching one, and a key of the wrong shape', async () => {
    const { svc } = make();
    await expect(svc.createUploadTarget(KEY, { maxBytes: 10, contentType: 'text/html' })).rejects.toThrow();
    await expect(svc.createUploadTarget(KEY, { maxBytes: 10, contentType: 'image/png' })).rejects.toThrow();
    for (const k of ['k', `docs/${UID}/a.jpg`, `itest/${U1}.jpg`, `docs/${UID}/${U1}.svg`, `../docs/${UID}/${U1}.jpg`]) {
      await expect(svc.createUploadTarget(k, { maxBytes: 10, contentType: 'image/jpeg' })).rejects.toThrow();
    }
  });
  it('pins the SDK retry budget (one retry)', async () => {
    expect(await createS3Client(env).config.maxAttempts()).toBe(2);
  });
});

describe('createDownloadUrl', () => {
  const exp = (u: string) => Number(new URL(u).searchParams.get('X-Amz-Expires'));
  it('clamps expiry to 1..300 and defaults to 300', async () => {
    const { svc } = make();
    const k = `docs/${UID}/x.pdf`;
    expect(exp(await svc.createDownloadUrl(k, 99999))).toBe(300);
    expect(exp(await svc.createDownloadUrl(k, 0))).toBe(1);
    expect(exp(await svc.createDownloadUrl(k, -5))).toBe(1);
    expect(exp(await svc.createDownloadUrl(k))).toBe(300);
  });
  it('forces attachment and a mime from the extension allow-list', async () => {
    const { svc } = make();
    const u = new URL(await svc.createDownloadUrl(`docs/${UID}/x.png`, 60, 'a.png'));
    expect(u.searchParams.get('response-content-disposition')).toBe("attachment; filename*=UTF-8''a.png");
    expect(u.searchParams.get('response-content-type')).toBe('image/png');
    const h = new URL(await svc.createDownloadUrl(`docs/${UID}/x.html`));
    expect(h.searchParams.get('response-content-type')).toBe('application/octet-stream');
  });
});

describe('contentDisposition sanitisation', () => {
  it('never lets quotes, CRLF, slashes or .. through', () => {
    const v = contentDisposition('a"b\r\nSet-Cookie: x=1/../..\\evil.pdf');
    expect(v.startsWith("attachment; filename*=UTF-8''")).toBe(true);
    expect(v).not.toMatch(/["\r\n\\]/);
    expect(v).not.toContain('..');
    expect(v).not.toContain('/');
    expect(v).not.toContain(';x');
  });
  it('percent-encodes unicode', () => {
    expect(contentDisposition('کارت ملی.jpg')).toBe(
      `attachment; filename*=UTF-8''${encodeURIComponent('کارت ملی.jpg')}`,
    );
  });
  it('never throws on lone surrogates, cut emoji or astral-only names', () => {
    const lone = String.fromCharCode(0xd800);
    expect(() => contentDisposition(`a${lone}b`)).not.toThrow();
    expect(contentDisposition(`a${lone}b`)).toMatch(/^attachment; filename\*=UTF-8''[A-Za-z0-9%._-]+$/);
    const cut = 'x'.repeat(99) + '\u{1F600}\u{1F600}';
    expect(decodeURIComponent(contentDisposition(cut).split("''")[1])).toBe('x'.repeat(99) + '\u{1F600}');
    const astral = '\u{1F600}'.repeat(300);
    expect(decodeURIComponent(contentDisposition(astral).split("''")[1])).toBe('\u{1F600}'.repeat(100));
    expect(contentDisposition(lone)).toBe("attachment; filename*=UTF-8''download");
  });
  it('keeps ZWNJ (Persian) but strips bidi overrides', () => {
    expect(decodeURIComponent(contentDisposition('\u0645\u06cc\u200c\u062e\u0648\u0627\u0647\u0645.pdf').split("''")[1])).toBe('\u0645\u06cc\u200c\u062e\u0648\u0627\u0647\u0645.pdf');
    expect(decodeURIComponent(contentDisposition('a\u202eb.pdf').split("''")[1])).toBe('ab.pdf');
  });
  it('falls back to a default for empty or dots-only names and caps length', () => {
    expect(contentDisposition()).toBe("attachment; filename*=UTF-8''download");
    expect(contentDisposition('..')).toBe("attachment; filename*=UTF-8''download");
    expect(contentDisposition('\r\n')).toBe("attachment; filename*=UTF-8''download");
    expect(contentDisposition('x'.repeat(500)).length).toBeLessThan(150);
  });
});

describe('sniffBuffer', () => {
  const pad = (b: number[], n = 32) => Buffer.concat([Buffer.from(b), Buffer.alloc(n)]);
  it('jpeg', () => expect(sniffBuffer(pad([0xff, 0xd8, 0xff, 0xe0]))).toEqual({ mime: 'image/jpeg', ext: 'jpg' }));
  it('png', () =>
    expect(sniffBuffer(pad([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))).toEqual({ mime: 'image/png', ext: 'png' }));
  it('pdf at offset 0 and within 1024', () => {
    expect(sniffBuffer(Buffer.from('%PDF-1.7\n'))).toEqual({ mime: 'application/pdf', ext: 'pdf' });
    expect(sniffBuffer(Buffer.concat([Buffer.alloc(1019), Buffer.from('%PDF-')]))).toEqual({
      mime: 'application/pdf',
      ext: 'pdf',
    });
  });
  it('pdf header after 1024 bytes -> null', () => {
    expect(sniffBuffer(Buffer.concat([Buffer.alloc(1020), Buffer.from('%PDF-')]))).toBeNull();
  });
  it('polyglot: jpeg header + html tail is jpeg by header', () => {
    expect(sniffBuffer(Buffer.concat([Buffer.from([0xff, 0xd8, 0xff]), Buffer.from('<html><script>')]))?.mime).toBe(
      'image/jpeg',
    );
  });
  it.each([
    ['svg', '<svg xmlns="http://www.w3.org/2000/svg"></svg>'],
    ['xml svg', '<?xml version="1.0"?><svg/>'],
    ['html', '<!doctype html><html>'],
    ['spaced html', '   \n  <html><body>'],
    ['gif', 'GIF89a......'],
    ['webp', 'RIFF....WEBPVP8 '],
    ['exe', 'MZ\x90\x00\x03'],
    ['zip', 'PK\x03\x04....'],
    ['text', 'hello world'],
    ['png truncated sig', '\x89PNG\r\n\x1a'],
  ])('%s -> null', (_n, body) => {
    expect(sniffBuffer(Buffer.from(body, 'latin1'))).toBeNull();
  });
  it('empty / short buffers -> null', () => {
    expect(sniffBuffer(Buffer.alloc(0))).toBeNull();
    expect(sniffBuffer(Buffer.from([0xff]))).toBeNull();
    expect(sniffBuffer(Buffer.from([0xff, 0xd8]))).toBeNull();
    expect(sniffBuffer(Buffer.from('%PDF'))).toBeNull();
  });
});

describe('StorageService I/O (mocked client)', () => {
  let logSpy: jest.SpyInstance;
  beforeEach(() => {
    logSpy = jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
  });
  afterEach(() => logSpy.mockRestore());

  it('ensureBucket creates a missing bucket once, with no ACL/policy, and caches', async () => {
    const calls: string[] = [];
    const { svc, send } = make(async (cmd) => {
      calls.push(cmd.constructor.name);
      if (cmd.constructor.name === 'HeadBucketCommand') throw named('NotFound', 404);
      return {};
    });
    await svc.ensureBucket();
    await svc.ensureBucket();
    expect(calls).toEqual(['HeadBucketCommand', 'CreateBucketCommand']);
    const create = send.mock.calls[1][0] as unknown as { input: Record<string, unknown> };
    expect(Object.keys(create.input)).toEqual(['Bucket']);
  });

  it('ensureBucket tolerates a creation race', async () => {
    const { svc } = make(async (cmd) => {
      if (cmd.constructor.name === 'HeadBucketCommand') throw named('NotFound', 404);
      throw named('BucketAlreadyOwnedByYou', 409);
    });
    await expect(svc.ensureBucket()).resolves.toBeUndefined();
  });

  it('head returns size/contentType, null when missing', async () => {
    const { svc } = make(async (cmd) => {
      if (cmd.constructor.name === 'HeadObjectCommand') {
        if (cmd.input.Key === 'gone') throw named('NotFound', 404);
        return { ContentLength: 42, ContentType: 'image/png' };
      }
      return {};
    });
    expect(await svc.head('here')).toEqual({ size: 42, contentType: 'image/png' });
    expect(await svc.head('gone')).toBeNull();
  });

  it('sniff issues a ranged GET of the first 4096 bytes and detects jpeg', async () => {
    const { svc, send } = make(async (cmd) =>
      cmd.constructor.name === 'GetObjectCommand'
        ? { Body: Readable.from([Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2])]) }
        : {},
    );
    expect(await svc.sniff('k')).toEqual({ mime: 'image/jpeg', ext: 'jpg' });
    const get = send.mock.calls.map((c) => c[0]).find((c) => c instanceof GetObjectCommand) as GetObjectCommand;
    expect(get.input.Range).toBe('bytes=0-4095');
  });

  it('sniff of a text body -> null; missing object -> null; empty object (416) -> null', async () => {
    let mode = 'text';
    const { svc } = make(async (cmd) => {
      if (cmd.constructor.name !== 'GetObjectCommand') return {};
      if (mode === 'missing') throw named('NoSuchKey', 404);
      if (mode === 'empty') throw named('InvalidRange', 416);
      return { Body: Readable.from([Buffer.from('just text')]) };
    });
    expect(await svc.sniff('k')).toBeNull();
    mode = 'missing';
    expect(await svc.sniff('k')).toBeNull();
    mode = 'empty';
    expect(await svc.sniff('k')).toBeNull();
  });

  it('delete sends DeleteObject with the key and is idempotent on 404', async () => {
    const { svc, send } = make(async (cmd) => {
      if (cmd.constructor.name === 'DeleteObjectCommand' && cmd.input.Key === 'gone') throw named('NoSuchKey', 404);
      return {};
    });
    await svc.delete('docs/x');
    await expect(svc.delete('gone')).resolves.toBeUndefined();
    const del = send.mock.calls.map((c) => c[0] as unknown as { constructor: { name: string }; input: { Key: string } });
    expect(del.find((c) => c.constructor.name === 'DeleteObjectCommand')?.input.Key).toBe('docs/x');
  });

  it('copy issues a server-side CopyObject within the bucket, with no ACL; 404 source is a typed not-found', async () => {
    const { svc, send } = make(async (cmd) => {
      if (cmd.constructor.name === 'CopyObjectCommand' && (cmd.input as { Key: string }).Key.includes('1111')) throw named('NoSuchKey', 404);
      return {};
    });
    await svc.copy(KEY, `docs/${UID}/final/${U1}.jpg`);
    const c = send.mock.calls.map((x) => x[0] as unknown as { constructor: { name: string }; input: Record<string, string> }).find((x) => x.constructor.name === 'CopyObjectCommand')!;
    expect(c.input.Key).toBe(`docs/${UID}/final/${U1}.jpg`);
    expect(c.input.CopySource).toMatch(/^[^/]+\/docs\/a1b2c3d4e5f6a1b2c3d4e5f6\/0b9a3c1e-5d2f-4a77-9c10-3e8f6a2b7d41\.jpg$/);
    expect(c.input.ACL).toBeUndefined();
    await expect(svc.copy(KEY, `docs/${UID}/final/11111111-1111-4111-8111-111111111111.jpg`)).rejects.toMatchObject({ status: 404 });
    await expect(svc.copy(`../x`, `docs/${UID}/final/${U1}.jpg`)).rejects.toThrow();
    await expect(svc.copy(KEY, KEY)).rejects.toThrow();
  });

  it.each(['head', 'sniff', 'delete', 'ensureBucket'] as const)(
    '%s maps connectivity errors to 503 without leaking endpoint or credentials',
    async (method) => {
      const { svc } = make(async () => {
        throw named('TimeoutError', undefined, 'connect ECONNREFUSED http://s3.invalid:9 dummy-secret-xyz dummy-access');
      });
      const p = method === 'ensureBucket' ? svc.ensureBucket() : svc[method]('k');
      await expect(p).rejects.toMatchObject({ status: 503, code: 'SERVICE_UNAVAILABLE' });
      const logged = JSON.stringify(logSpy.mock.calls);
      expect(logged).toContain('TimeoutError');
      for (const s of ['s3.invalid', 'dummy-secret-xyz', 'dummy-access', 'ECONNREFUSED']) {
        expect(logged).not.toContain(s);
      }
      const err = await p.catch((e: Error) => e);
      expect(JSON.stringify(err) + (err as Error).message).not.toMatch(/s3\.invalid|dummy-/);
    },
  );

  it('NoSuchBucket after a cached ensure clears the cache, answers 503, and the next call re-ensures', async () => {
    let missing = true;
    const calls: string[] = [];
    const { svc } = make(async (cmd) => {
      calls.push(cmd.constructor.name);
      if (cmd.constructor.name === 'HeadObjectCommand' && missing) {
        missing = false;
        throw named('NoSuchBucket', 404);
      }
      return { ContentLength: 3 };
    });
    await expect(svc.head('k')).rejects.toMatchObject({ status: 503 });
    expect(await svc.head('k')).toEqual({ size: 3, contentType: undefined });
    expect(calls.filter((c) => c === 'HeadBucketCommand')).toHaveLength(2);
  });

  it('uses a HeadObjectCommand for head (not GET)', async () => {
    const { svc, send } = make(async () => ({ ContentLength: 1 }));
    await svc.head('k');
    expect(send.mock.calls.some((c) => c[0] instanceof HeadObjectCommand)).toBe(true);
  });
});
