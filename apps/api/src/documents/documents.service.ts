import { Injectable, Logger } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { isValidObjectId, Types, type Model } from 'mongoose';
import { AuditService } from '../audit/audit.service';
import { AppError } from '../common/errors';
import { RateLimiter } from '../redis/rate-limiter';
import { SettingsService } from '../settings/settings.service';
import { StorageService } from '../storage/storage.service';
import type { Role } from '../users/account-status';
import { guardedRead, UsersService } from '../users/users.service';
import { allowedDocuments, extForMime, requiredDocuments, sanitizeFileName, type DocumentType } from './document-requirements';
import { DocumentRecord, type DocumentStatus } from './document.schema';
import {
  documentCompletedSchema, documentSummarySchema, uploadUrlResponseSchema,
  type DocumentCompletedDto, type DocumentSummaryDto, type UploadUrlRequest, type UploadUrlResponseDto,
} from './documents.dto';

/** Upload-url requests per user per hour, and the cap of rows waiting for their upload. */
export const UPLOAD_URL_LIMIT = 30;
export const UPLOAD_URL_WINDOW_SECONDS = 3600;
export const MAX_PENDING_PER_USER = 30;
/** Presigned POST validity; StorageService clamps to 300 s as well. */
export const UPLOAD_EXPIRES_SECONDS = 300;
export const STALE_PENDING_MS = 24 * 3600 * 1000;
const PURGE_BATCH = 500;

export interface DocumentOwner {
  userId: string;
  ip?: string;
}

/** Statuses a user may delete. Approved documents are never destroyed by the user. */
const DELETABLE: readonly DocumentStatus[] = ['pending_upload', 'uploaded', 'rejected', 'rejected_content'];
/** Statuses shown in GET /documents. */
const LISTED: readonly DocumentStatus[] = ['uploaded', 'approved', 'rejected'];

const notFound = () => new AppError('DOCUMENT_NOT_FOUND', 404);

@Injectable()
export class DocumentsService {
  private readonly logger = new Logger(DocumentsService.name);

  constructor(
    @InjectModel(DocumentRecord.name) private readonly model: Model<DocumentRecord>,
    private readonly storage: StorageService,
    private readonly settings: SettingsService,
    private readonly users: UsersService,
    private readonly audit: AuditService,
    private readonly limiter: RateLimiter,
  ) {}

  /** Owner object id from the token-derived id; an invalid id can only mean a bad document id elsewhere. */
  private oid(id: string): Types.ObjectId {
    return new Types.ObjectId(id);
  }

  private async ownerState(userId: string): Promise<{ role: Role; status: string }> {
    const state = await this.users.getAuthState(userId);
    if (!state) throw new AppError('UNAUTHORIZED', 401);
    if (requiredDocuments(state.role).length === 0) throw new AppError('FORBIDDEN_ROLE', 403); // staff have no documents
    return state;
  }

  /** The caller's own document in any of `statuses`, else 404. EVERY by-id lookup goes through here (owner filter). */
  private async findOwn(owner: DocumentOwner, id: string, statuses?: readonly DocumentStatus[]) {
    if (!isValidObjectId(id)) throw notFound();
    const doc = await guardedRead(
      this.model
        .findOne({ _id: id, userId: this.oid(owner.userId), ...(statuses ? { status: { $in: statuses } } : {}) })
        .lean(),
    );
    if (!doc) throw notFound();
    return doc;
  }

  async createUploadUrl(owner: DocumentOwner, dto: UploadUrlRequest): Promise<UploadUrlResponseDto> {
    const state = await this.ownerState(owner.userId);
    if (!allowedDocuments(state.role).includes(dto.type)) throw new AppError('DOCUMENT_TYPE_NOT_ALLOWED', 409);

    // Limits and format are checked against the settings BEFORE anything is created or any storage call is made.
    const limit = (await this.settings.getDocumentLimits())[dto.type];
    const ext = extForMime(dto.mime);
    if (!ext || !(limit.mime as readonly string[]).includes(dto.mime)) throw new AppError('DOCUMENT_FORMAT_NOT_ALLOWED', 415);
    if (dto.size > limit.maxBytes) throw new AppError('DOCUMENT_TOO_LARGE', 422);

    const userOid = this.oid(owner.userId);
    if (state.status === 'approved' && (await guardedRead(this.model.exists({ userId: userOid, type: dto.type, status: 'approved' })))) {
      throw new AppError('DOCUMENT_LOCKED', 409);
    }

    const hit = await this.limiter.hit(`doc-upload:${owner.userId}`, UPLOAD_URL_LIMIT, UPLOAD_URL_WINDOW_SECONDS);
    if (!hit.allowed) throw new AppError('DOCUMENT_UPLOAD_LIMIT', 429, { retryAfterSeconds: hit.retryAfterSeconds });
    if ((await guardedRead(this.model.countDocuments({ userId: userOid, status: 'pending_upload' }))) >= MAX_PENDING_PER_USER) {
      throw new AppError('DOCUMENT_UPLOAD_LIMIT', 429);
    }

    const key = StorageService.newObjectKey(owner.userId, ext);
    // The policy caps the object at the DECLARED size (already validated against the limit above).
    const upload = await this.storage.createUploadTarget(key, { maxBytes: dto.size, contentType: dto.mime, expiresSeconds: UPLOAD_EXPIRES_SECONDS });
    const doc = await this.model.create({
      userId: userOid,
      type: dto.type,
      status: 'pending_upload',
      key,
      declaredMime: dto.mime,
      declaredSize: dto.size,
      originalNameSafe: sanitizeFileName(dto.fileName),
    });
    return uploadUrlResponseSchema.parse({ documentId: String(doc._id), upload: { url: upload.url, fields: upload.fields } });
  }

  async complete(owner: DocumentOwner, id: string): Promise<DocumentCompletedDto> {
    const state = await this.ownerState(owner.userId);
    const doc = await this.findOwn(owner, id);
    const view = (status: DocumentStatus) => documentCompletedSchema.parse({ id: String(doc._id), type: doc.type, status });

    // Idempotent: a document that already passed the check just answers with its state.
    if (doc.status === 'uploaded' || doc.status === 'approved') return view(doc.status);
    if (doc.status === 'rejected_content') throw new AppError('DOCUMENT_CONTENT_INVALID', 422);
    if (doc.status !== 'pending_upload') {
      throw doc.status === 'replaced' ? notFound() : new AppError('DOCUMENT_LOCKED', 409);
    }
    StorageService.assertOwnKey(doc.key, owner.userId);

    const head = await this.storage.head(doc.key);
    if (!head) throw new AppError('DOCUMENT_NOT_UPLOADED', 409);

    const limit = (await this.settings.getDocumentLimits())[doc.type];
    if (head.size > limit.maxBytes || head.size > doc.declaredSize) {
      await this.rejectContent(doc);
      throw new AppError('DOCUMENT_TOO_LARGE', 422);
    }
    const sniffed = await this.storage.sniff(doc.key);
    if (!sniffed || !(limit.mime as readonly string[]).includes(sniffed.mime) || sniffed.mime !== doc.declaredMime) {
      await this.rejectContent(doc);
      throw new AppError('DOCUMENT_CONTENT_INVALID', 422);
    }

    // Approved documents are never replaced while the account itself is approved.
    const userOid = this.oid(owner.userId);
    const older = await guardedRead(
      this.model
        .find({ userId: userOid, type: doc.type, _id: { $lt: doc._id }, status: { $in: ['uploaded', 'approved', 'rejected'] } })
        .lean(),
    );
    if (state.status === 'approved' && older.some((o) => o.status === 'approved')) {
      await this.rejectContent(doc, false);
      throw new AppError('DOCUMENT_LOCKED', 409);
    }

    const done = await this.model.findOneAndUpdate(
      { _id: doc._id, userId: userOid, status: 'pending_upload' },
      { $set: { status: 'uploaded', sniffedMime: sniffed.mime, size: head.size, uploadedAt: new Date() } },
      { returnDocument: 'after' },
    );
    if (!done) {
      // Lost a race with a concurrent complete/delete: report the current state.
      const now = await this.findOwn(owner, id, ['uploaded', 'approved']);
      return view(now.status);
    }

    for (const o of older) {
      const replaced = await this.model.updateOne({ _id: o._id, userId: userOid, status: o.status }, { $set: { status: 'replaced' } });
      // The user never destroys an approved document's file; any other superseded file is deleted.
      if (replaced.modifiedCount === 1 && o.status !== 'approved') await this.deleteObjectQuietly(o.key);
    }
    await this.audit.record({
      actorId: owner.userId,
      actorRole: state.role,
      action: 'document.upload',
      targetType: 'document',
      targetId: String(doc._id),
      meta: { documentId: String(doc._id), type: doc.type },
      ...(owner.ip ? { ip: owner.ip } : {}),
    });
    return view('uploaded');
  }

  async list(owner: DocumentOwner): Promise<DocumentSummaryDto[]> {
    await this.ownerState(owner.userId);
    const rows = await guardedRead(
      this.model.find({ userId: this.oid(owner.userId), status: { $in: LISTED } }).sort({ _id: 1 }).lean(),
    );
    return rows.map((r) =>
      documentSummarySchema.parse({
        id: String(r._id),
        type: r.type,
        status: r.status,
        ...(r.status === 'rejected' && r.rejectReason ? { rejectReason: r.rejectReason } : {}),
      }),
    );
  }

  async remove(owner: DocumentOwner, id: string): Promise<void> {
    const state = await this.ownerState(owner.userId);
    const doc = await this.findOwn(owner, id, ['pending_upload', 'uploaded', 'rejected', 'rejected_content', 'approved']);
    if (!DELETABLE.includes(doc.status)) throw new AppError('DOCUMENT_LOCKED', 409);
    // Conditional on the status we validated: a concurrent approval wins over this delete.
    const res = await this.model.deleteOne({ _id: doc._id, userId: this.oid(owner.userId), status: doc.status });
    if (res.deletedCount !== 1) throw new AppError('DOCUMENT_LOCKED', 409);
    await this.storage.delete(doc.key);
    await this.audit.record({
      actorId: owner.userId,
      actorRole: state.role,
      action: 'document.delete',
      targetType: 'document',
      targetId: String(doc._id),
      meta: { documentId: String(doc._id), type: doc.type },
      ...(owner.ip ? { ip: owner.ip } : {}),
    });
  }

  /**
   * Deletes `pending_upload` rows (and any object that was uploaded but never completed) older than 24 h.
   * Not scheduled yet. A storage failure leaves that row for the next run.
   */
  async purgeStalePending(now: Date = new Date()): Promise<{ purged: number; failed: number }> {
    const cutoff = new Date(now.getTime() - STALE_PENDING_MS);
    const rows = await this.model.find({ status: 'pending_upload', createdAt: { $lt: cutoff } }).limit(PURGE_BATCH).lean();
    let purged = 0;
    let failed = 0;
    for (const r of rows) {
      try {
        await this.storage.delete(r.key);
        const res = await this.model.deleteOne({ _id: r._id, status: 'pending_upload' });
        if (res.deletedCount === 1) purged += 1;
      } catch {
        failed += 1; // class name only: errors may embed storage endpoints
        this.logger.warn('stale document purge: one row skipped');
      }
    }
    return { purged, failed };
  }

  /** Invalid content: the object is removed and the row can never become `uploaded`. */
  private async rejectContent(doc: { _id: unknown; key: string }, markRow = true): Promise<void> {
    await this.deleteObjectQuietly(doc.key);
    if (markRow) await this.model.updateOne({ _id: doc._id, status: 'pending_upload' }, { $set: { status: 'rejected_content' } });
    else await this.model.deleteOne({ _id: doc._id, status: 'pending_upload' });
  }

  private async deleteObjectQuietly(key: string): Promise<void> {
    try {
      await this.storage.delete(key);
    } catch {
      this.logger.warn('document object delete failed; it is orphaned until cleanup');
    }
  }
}
