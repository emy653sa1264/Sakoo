import { randomUUID } from 'node:crypto';
import { Inject, Injectable, Logger, Optional } from '@nestjs/common';
import {
  CopyObjectCommand,
  CreateBucketCommand,
  DeleteObjectCommand,
  GetObjectCommand,
  HeadBucketCommand,
  HeadObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import { createPresignedPost } from '@aws-sdk/s3-presigned-post';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { AppError } from '../common/errors';
import { ENV } from '../config/config.module';
import type { Env } from '../config/env';
import { sniffBuffer, type Sniffed } from './sniff';

export const S3_CLIENT = Symbol('S3_CLIENT');

const MAX_EXPIRY = 300;
const OP_TIMEOUT_MS = 2000;
const SNIFF_BYTES = 4096;
const USER_ID = /^[a-f0-9]{24}$/;
const KEY_SHAPE = /^docs\/([a-f0-9]{24})\/(final\/)?[0-9a-f-]{36}\.(jpg|png|pdf)$/;
const EXT_MIME: Record<string, string> = { jpg: 'image/jpeg', png: 'image/png', pdf: 'application/pdf' };

export function createS3Client(env: Pick<Env, 'S3_ENDPOINT' | 'S3_ACCESS_KEY' | 'S3_SECRET_KEY' | 'S3_REGION' | 'S3_FORCE_PATH_STYLE'>): S3Client {
  return new S3Client({
    endpoint: env.S3_ENDPOINT,
    region: env.S3_REGION,
    forcePathStyle: env.S3_FORCE_PATH_STYLE,
    credentials: { accessKeyId: env.S3_ACCESS_KEY, secretAccessKey: env.S3_SECRET_KEY },
    maxAttempts: 2, // 1 try + 1 retry; pinned by a unit test (the 2 s per-call abort still bounds latency)
    requestHandler: { connectionTimeout: 3000, requestTimeout: 3000 },
  });
}

export class StorageUnavailableError extends AppError {
  constructor() {
    super('SERVICE_UNAVAILABLE', 503);
  }
}

/** Builds the `Content-Disposition` value: always `attachment`, name sanitised, non-ASCII percent-encoded. */
export function contentDisposition(filename?: string): string {
  // toWellFormed() replaces lone surrogates with U+FFFD, so encodeURIComponent below cannot throw URIError.
  let name = ((filename ?? '') as string & { toWellFormed(): string })
    .toWellFormed()
    .replace(/[\p{Cc}\p{Zl}\p{Zp}]|(?![\u200c\u200d])\p{Cf}/gu, '')
    .replace(/[\\/"';:<>|?*%]/g, '_')
    .replace(/\.{2,}/g, '.')
    .trim()
    .replace(/^\.+/, '');
  name = [...name].slice(0, 100).join(''); // by code point: never cuts a surrogate pair
  name = name.replace(/\uFFFD/g, ''); // lone surrogates replaced by toWellFormed()
  if (!name) name = 'download';
  let enc: string;
  try {
    enc = encodeURIComponent(name).replace(/['()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);
  } catch {
    enc = 'download';
  }
  return `attachment; filename*=UTF-8''${enc}`;
}

function errName(err: unknown): string {
  return err instanceof Error ? err.name : typeof err;
}

function httpStatus(err: unknown): number | undefined {
  return (err as { $metadata?: { httpStatusCode?: number } })?.$metadata?.httpStatusCode;
}

@Injectable()
export class StorageService {
  private readonly logger = new Logger(StorageService.name);
  private readonly client: S3Client;
  private readonly bucket: string;
  private bucketReady?: Promise<void>;

  constructor(
    @Inject(ENV) env: Env,
    @Optional() @Inject(S3_CLIENT) client?: S3Client,
  ) {
    this.client = client ?? createS3Client(env);
    this.bucket = env.S3_BUCKET;
  }

  /** Keys are always server-generated; never build one from client input. */
  static newObjectKey(userId: string, ext: string, final = false): string {
    if (!USER_ID.test(userId)) throw new Error('invalid user id for object key');
    if (!Object.prototype.hasOwnProperty.call(EXT_MIME, ext)) throw new Error('invalid extension for object key');
    return `docs/${userId}/${final ? 'final/' : ''}${randomUUID()}.${ext}`;
  }

  /** Final keys (`docs/{uid}/final/...`) are written only by copy(); a presigned upload may never target one. */
  static isFinalKey(key: string): boolean {
    return KEY_SHAPE.exec(key)?.[2] !== undefined;
  }

  /** Throws FORBIDDEN unless the key has exactly the server-generated shape AND belongs to this user. */
  static assertOwnKey(key: string, userId: string): void {
    const m = KEY_SHAPE.exec(key);
    if (!USER_ID.test(userId) || !m || m[1] !== userId) throw new AppError('FORBIDDEN', 403);
  }

  /** Prefix-only variant (e.g. listing/cleanup helpers). */
  static assertOwnPrefix(key: string, userId: string): void {
    if (!USER_ID.test(userId) || !key.startsWith(`docs/${userId}/`) || key.includes('..')) {
      throw new AppError('FORBIDDEN', 403);
    }
  }

  async ensureBucket(): Promise<void> {
    this.bucketReady ??= this.doEnsureBucket().catch((err) => {
      this.bucketReady = undefined; // retry on next use
      throw err;
    });
    return this.bucketReady;
  }

  private async doEnsureBucket(): Promise<void> {
    try {
      await this.send(new HeadBucketCommand({ Bucket: this.bucket }));
      return;
    } catch (err) {
      if (!(err instanceof AppError) || err.details?.notFound !== true) throw err;
    }
    try {
      // No ACL, no policy: the bucket stays private.
      await this.send(new CreateBucketCommand({ Bucket: this.bucket }));
    } catch (err) {
      if (err instanceof AppError && err.details?.conflict === true) return;
      throw err;
    }
  }

  async createUploadTarget(
    key: string,
    opts: { maxBytes: number; contentType: string; expiresSeconds?: number },
  ): Promise<{ url: string; fields: Record<string, string> }> {
    if (!Number.isInteger(opts.maxBytes) || opts.maxBytes < 1) throw new Error('maxBytes must be a positive integer');
    const m = KEY_SHAPE.exec(key);
    const ext = m?.[3];
    if (!ext || m?.[2]) throw new Error('invalid object key shape');
    if (EXT_MIME[ext] !== opts.contentType) throw new Error('content type not allowed for this key');
    const expires = Math.min(Math.max(Math.floor(opts.expiresSeconds ?? MAX_EXPIRY), 1), MAX_EXPIRY);
    await this.ensureBucket();
    try {
      return await createPresignedPost(this.client, {
        Bucket: this.bucket,
        Key: key,
        Expires: expires,
        Fields: { 'Content-Type': opts.contentType },
        Conditions: [
          ['content-length-range', 1, opts.maxBytes],
          ['eq', '$Content-Type', opts.contentType],
        ],
      });
    } catch (err) {
      throw this.unavailable(err);
    }
  }

  /**
   * Server-side copy inside the private bucket (no ACL). Source and destination must both be well-formed keys of
   * the same owner; a missing source is a typed 404 AppError.
   */
  async copy(srcKey: string, destKey: string): Promise<void> {
    const s = KEY_SHAPE.exec(srcKey);
    const d = KEY_SHAPE.exec(destKey);
    if (!s || !d || s[1] !== d[1] || srcKey === destKey) throw new Error('invalid copy keys');
    await this.ensureBucket();
    await this.send(new CopyObjectCommand({ Bucket: this.bucket, Key: destKey, CopySource: `${this.bucket}/${srcKey}` }));
  }

  async head(key: string): Promise<{ size: number; contentType?: string } | null> {
    await this.ensureBucket();
    try {
      const r = await this.send<{ ContentLength?: number; ContentType?: string }>(new HeadObjectCommand({ Bucket: this.bucket, Key: key }));
      return { size: r.ContentLength ?? 0, contentType: r.ContentType };
    } catch (err) {
      if (err instanceof AppError && err.details?.notFound === true) return null;
      throw err;
    }
  }

  /** Ranged GET of the first bytes only; the whole object is never downloaded. */
  async sniff(key: string): Promise<Sniffed | null> {
    await this.ensureBucket();
    try {
      const r = await this.send<{ Body?: unknown }>(
        new GetObjectCommand({ Bucket: this.bucket, Key: key, Range: `bytes=0-${SNIFF_BYTES - 1}` }),
      );
      if (!r.Body) return null;
      const bytes = await this.readBounded(r.Body as AsyncIterable<Uint8Array>);
      return sniffBuffer(bytes);
    } catch (err) {
      if (err instanceof AppError && (err.details?.notFound === true || err.details?.badRange === true)) return null;
      if (err instanceof AppError) throw err;
      throw this.unavailable(err);
    }
  }

  private async readBounded(body: AsyncIterable<Uint8Array>): Promise<Uint8Array> {
    const chunks: Buffer[] = [];
    let total = 0;
    const timer = AbortSignal.timeout(OP_TIMEOUT_MS);
    for await (const c of body) {
      if (timer.aborted) throw new Error('timeout');
      chunks.push(Buffer.from(c));
      total += c.length;
      if (total >= SNIFF_BYTES) break;
    }
    return Buffer.concat(chunks).subarray(0, SNIFF_BYTES);
  }

  /** Signed GET. Always `attachment`, with Content-Type forced from the key's allow-listed extension. */
  async createDownloadUrl(key: string, expiresSeconds = MAX_EXPIRY, downloadFilename?: string): Promise<string> {
    const expires = Math.min(Math.max(Math.floor(Number.isFinite(expiresSeconds) ? expiresSeconds : MAX_EXPIRY), 1), MAX_EXPIRY);
    const ext = key.slice(key.lastIndexOf('.') + 1).toLowerCase();
    const mime = Object.prototype.hasOwnProperty.call(EXT_MIME, ext) ? EXT_MIME[ext] : 'application/octet-stream';
    try {
      return await getSignedUrl(
        this.client,
        new GetObjectCommand({
          Bucket: this.bucket,
          Key: key,
          ResponseContentDisposition: contentDisposition(downloadFilename),
          ResponseContentType: mime,
        }),
        { expiresIn: expires },
      );
    } catch (err) {
      throw this.unavailable(err);
    }
  }

  /** Idempotent: deleting a missing object succeeds. */
  async delete(key: string): Promise<void> {
    await this.ensureBucket();
    try {
      await this.send(new DeleteObjectCommand({ Bucket: this.bucket, Key: key }));
    } catch (err) {
      if (err instanceof AppError && err.details?.notFound === true) return;
      throw err;
    }
  }

  /** Time-boxed send; every failure becomes a typed AppError (503 unless it is a recognised 404/409/416). */
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  private async send<O>(cmd: any): Promise<O> {
    try {
      return (await this.client.send(cmd, { abortSignal: AbortSignal.timeout(OP_TIMEOUT_MS) })) as O;
    } catch (err) {
      const status = httpStatus(err);
      const name = errName(err);
      if (name === 'NoSuchBucket') {
        // Bucket vanished after a cached ensure: forget the cache so the next call re-creates it; this call fails closed.
        this.bucketReady = undefined;
        throw this.unavailable(err);
      }
      if (status === 404 || name === 'NotFound' || name === 'NoSuchKey') {
        throw new AppError('NOT_FOUND', 404, { notFound: true });
      }
      if (name === 'BucketAlreadyOwnedByYou' || name === 'BucketAlreadyExists') {
        throw new AppError('CONFLICT', 409, { conflict: true });
      }
      if (status === 416 || name === 'InvalidRange') {
        throw new AppError('BAD_REQUEST', 400, { badRange: true });
      }
      throw this.unavailable(err);
    }
  }

  /** Logs the error class name only: messages can embed the endpoint or credentials. */
  private unavailable(err: unknown): StorageUnavailableError {
    if (err instanceof StorageUnavailableError) return err;
    this.logger.error(`storage unavailable: ${errName(err)}`);
    return new StorageUnavailableError();
  }
}
