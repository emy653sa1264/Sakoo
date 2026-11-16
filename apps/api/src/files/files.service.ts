import { Inject, Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { type Model, Types, isValidObjectId } from 'mongoose';
import { randomUUID } from 'node:crypto';
import { fileTypeFromBuffer } from 'file-type';
import { StoredFile, StoredFileDocument, FileKind } from './file.schema.js';
import { STORAGE, StorageAdapter } from './storage.adapter.js';
import { AppException } from '../common/errors.js';
import type { UserDocument } from '../users/user.schema.js';

export const MAX_UPLOAD_BYTES = 5 * 1024 * 1024;

const ALLOWED: Record<FileKind, string[]> = {
  photo: ['image/jpeg', 'image/png'],
  document: ['application/pdf', 'image/jpeg', 'image/png'],
};
const EXT: Record<string, string> = { 'image/jpeg': 'jpg', 'image/png': 'png', 'application/pdf': 'pdf' };

@Injectable()
export class FilesService {
  constructor(
    @InjectModel(StoredFile.name) private readonly files: Model<StoredFile>,
    @Inject(STORAGE) private readonly storage: StorageAdapter,
  ) {}

  async upload(owner: UserDocument, kind: FileKind, buf: Buffer, originalName: string): Promise<StoredFileDocument> {
    if (buf.length > MAX_UPLOAD_BYTES) throw new AppException('FILE_TOO_LARGE', 'حجم فایل حداکثر ۵ مگابایت است.', 413);
    const detected = await fileTypeFromBuffer(buf);
    if (!detected || !ALLOWED[kind].includes(detected.mime)) {
      const allowed = kind === 'photo' ? 'JPG یا PNG' : 'PDF، JPG یا PNG';
      throw new AppException('UNSUPPORTED_FILE', `فرمت فایل باید ${allowed} باشد.`, 415);
    }
    const key = `${owner.id}/${randomUUID()}.${EXT[detected.mime]}`;
    await this.storage.put(key, buf, detected.mime);
    return this.files.create({
      ownerId: owner._id,
      kind,
      mime: detected.mime,
      size: buf.length,
      originalName: originalName.slice(0, 200),
      key,
    });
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
