import { Inject, Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { type Model, Types, isValidObjectId } from 'mongoose';
import { randomUUID } from 'node:crypto';
import { rm } from 'node:fs/promises';
import { fileTypeFromBuffer, fileTypeFromFile } from 'file-type';
import { StoredFile, StoredFileDocument, FileKind } from './file.schema.js';
import { STORAGE, StorageAdapter } from './storage.adapter.js';
import { AppException } from '../common/errors.js';
import type { UserDocument } from '../users/user.schema.js';

export const MAX_UPLOAD_BYTES = 5 * 1024 * 1024;
/** Club video submissions (board 07: 15–60 s, ≥720p). Also the multer hard limit. */
export const MAX_VIDEO_BYTES = 100 * 1024 * 1024;

const LIMIT: Record<FileKind, [number, string]> = {
  photo: [MAX_UPLOAD_BYTES, 'حجم فایل حداکثر ۵ مگابایت است.'],
  document: [MAX_UPLOAD_BYTES, 'حجم فایل حداکثر ۵ مگابایت است.'],
  video: [MAX_VIDEO_BYTES, 'حجم ویدئو حداکثر ۱۰۰ مگابایت است.'],
};
const ALLOWED: Record<FileKind, string[]> = {
  photo: ['image/jpeg', 'image/png'],
  document: ['application/pdf', 'image/jpeg', 'image/png'],
  video: ['video/mp4', 'video/webm', 'video/quicktime'],
};
const ALLOWED_LABEL: Record<FileKind, string> = { photo: 'JPG یا PNG', document: 'PDF، JPG یا PNG', video: 'MP4، WebM یا MOV' };
const EXT: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'application/pdf': 'pdf',
  'video/mp4': 'mp4',
  'video/webm': 'webm',
  'video/quicktime': 'mov',
};

@Injectable()
export class FilesService {
  constructor(
    @InjectModel(StoredFile.name) private readonly files: Model<StoredFile>,
    @Inject(STORAGE) private readonly storage: StorageAdapter,
  ) {}

  /** Byte limit and message per kind; also used by the upload interceptor to cut oversized bodies off while receiving. */
  static limitFor(kind: FileKind): [number, string] {
    return LIMIT[kind];
  }

  async upload(owner: UserDocument, kind: FileKind, buf: Buffer, originalName: string): Promise<StoredFileDocument> {
    const mime = await this.check(kind, buf.length, await fileTypeFromBuffer(buf));
    const key = this.keyFor(owner, mime);
    await this.storage.put(key, buf, mime);
    return this.record(owner, kind, mime, buf.length, originalName, key);
  }

  /** Same as upload, for a body multer already streamed to a temp file (videos). The temp file is always consumed. */
  async uploadFromDisk(owner: UserDocument, kind: FileKind, path: string, size: number, originalName: string): Promise<StoredFileDocument> {
    try {
      const mime = await this.check(kind, size, await fileTypeFromFile(path));
      const key = this.keyFor(owner, mime);
      await this.storage.putFile(key, path, mime);
      return await this.record(owner, kind, mime, size, originalName, key);
    } finally {
      await rm(path, { force: true });
    }
  }

  private async check(kind: FileKind, size: number, detected: { mime: string } | undefined): Promise<string> {
    const [max, tooLarge] = LIMIT[kind];
    if (size > max) throw new AppException('FILE_TOO_LARGE', tooLarge, 413);
    if (!detected || !ALLOWED[kind].includes(detected.mime)) {
      throw new AppException('UNSUPPORTED_FILE', `فرمت فایل باید ${ALLOWED_LABEL[kind]} باشد.`, 415);
    }
    return detected.mime;
  }

  private keyFor(owner: UserDocument, mime: string) {
    return `${owner.id}/${randomUUID()}.${EXT[mime]}`;
  }

  private record(owner: UserDocument, kind: FileKind, mime: string, size: number, originalName: string, key: string) {
    return this.files.create({ ownerId: owner._id, kind, mime, size, originalName: originalName.slice(0, 200), key });
  }

  async findAccessible(id: string, user: UserDocument): Promise<StoredFileDocument> {
    const file = isValidObjectId(id) ? await this.files.findById(id) : null;
    if (!file) throw new AppException('FILE_NOT_FOUND', 'فایل یافت نشد.', 404);
    const isAdmin = user.roles.some((r) => r.role === 'super_admin' && r.status === 'approved');
    if (!isAdmin && !file.public && !file.ownerId.equals(user._id)) {
      throw new AppException('FORBIDDEN', 'به این فایل دسترسی ندارید.', 403);
    }
    return file;
  }

  /** A file anyone may fetch without a token (published photos only); 404 for everything else. */
  async findPublic(id: string): Promise<StoredFileDocument> {
    const file = isValidObjectId(id) ? await this.files.findOne({ _id: id, public: true }) : null;
    if (!file) throw new AppException('FILE_NOT_FOUND', 'فایل یافت نشد.', 404);
    return file;
  }

  stream(file: StoredFileDocument) {
    return this.storage.get(file.key);
  }

  /** Makes photos viewable by signed-in users. Only photo-kind files are ever published. */
  async publishPhotos(ids: string[]): Promise<void> {
    const valid = ids.filter(isValidObjectId);
    if (valid.length) await this.files.updateMany({ _id: { $in: valid }, kind: 'photo' }, { $set: { public: true } });
  }

  findMany(ids: string[]): Promise<StoredFileDocument[]> {
    return this.files.find({ _id: { $in: ids.filter(isValidObjectId) } }).exec();
  }

  /** Throws 400 FILE_NOT_OWNED unless every id is a file uploaded by `userId`. */
  async assertOwned(fileIds: string[], userId: string | Types.ObjectId): Promise<void> {
    const unique = [...new Set(fileIds)];
    if (!unique.every(isValidObjectId)) throw notOwned();
    const count = await this.files.countDocuments({ _id: { $in: unique }, ownerId: new Types.ObjectId(String(userId)) });
    if (count !== unique.length) throw notOwned();
  }
}

const notOwned = () => new AppException('FILE_NOT_OWNED', 'فایل انتخاب‌شده معتبر نیست. دوباره بارگذاری کنید.', 400);
