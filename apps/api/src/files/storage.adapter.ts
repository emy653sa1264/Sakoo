import { Injectable } from '@nestjs/common';
import { createReadStream } from 'node:fs';
import { copyFile, mkdir, rm, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import type { Readable } from 'node:stream';
import { env } from '../config/env.js';

/** Blob storage port. LocalStorageAdapter now; an S3-compatible adapter later. */
export interface StorageAdapter {
  put(key: string, data: Buffer, mime: string): Promise<void>;
  /** Moves a received temp file into storage (the temp file is removed). */
  putFile(key: string, srcPath: string, mime: string): Promise<void>;
  get(key: string): Promise<Readable>;
  delete(key: string): Promise<void>;
}
export const STORAGE = Symbol('STORAGE');

@Injectable()
export class LocalStorageAdapter implements StorageAdapter {
  private readonly root = resolve(env().UPLOAD_DIR);

  private path(key: string): string {
    const p = resolve(join(this.root, key));
    if (!p.startsWith(this.root)) throw new Error('invalid storage key');
    return p;
  }

  async put(key: string, data: Buffer): Promise<void> {
    const p = this.path(key);
    await mkdir(dirname(p), { recursive: true });
    await writeFile(p, data);
  }

  async putFile(key: string, srcPath: string): Promise<void> {
    const p = this.path(key);
    await mkdir(dirname(p), { recursive: true });
    await copyFile(srcPath, p);
    await rm(srcPath, { force: true });
  }

  async get(key: string): Promise<Readable> {
    return createReadStream(this.path(key));
  }

  async delete(key: string): Promise<void> {
    await rm(this.path(key), { force: true });
  }
}
