import { Injectable, Logger } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { isValidObjectId, Types, type Model } from 'mongoose';
import { AuditService } from '../audit/audit.service';
import { AppError } from '../common/errors';
import { RateLimiter } from '../redis/rate-limiter';
import { SettingsService } from '../settings/settings.service';
import { StorageService } from '../storage/storage.service';
import type { Role } from '../users/account-status';
import { guardedRead } from '../common/db-guard';
import { UsersService } from '../users/users.service';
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
/** A pending_upload row older than this is stale: it no longer counts toward the cap, cannot be completed, and is purged. */
export const STALE_PENDING_MS = 3600 * 1000;
const CLEANUP_BATCH = 500;

export interface DocumentOwner {
  userId: string;
  ip?: string;
}

type Row = { _id: unknown; userId: Types.ObjectId; type: DocumentType; status: DocumentStatus; key: string; cleanupKeys?: string[] };

/**
 * Statuses a user may delete. Approved documents are never destroyed by the user. RETENTION: a `replaced` row that was
 * approved keeps its object as a retention copy for staff; it is invisible to the user and never auto-deleted here.
 * NOTE: registration tokens cannot be revoked individually; their TTL (Task 15: at most 15 minutes) is the only bound.
 */
const DELETABLE: readonly DocumentStatus[] = ['pending_upload', 'uploaded', 'rejected', 'rejected_content'];
/** Tombstones: invisible to the user on every route. */
const HIDDEN: readonly DocumentStatus[] = ['deleting', 'purging'];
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

  private oid(id: string): Types.ObjectId {
    return new Types.ObjectId(id);
  }

  private async ownerState(userId: string): Promise<{ role: Role; status: string }> {
    const state = await this.users.getAuthState(userId);
    if (!state) throw new AppError('UNAUTHORIZED', 401);
    if (requiredDocuments(state.role).length === 0) throw new AppError('FORBIDDEN_ROLE', 403); // staff have no documents
    return state;
  }

  /** The caller's own, non-tombstoned document (optionally in `statuses`), else 404. EVERY by-id lookup goes through here (owner filter). */
  private async findOwn(owner: DocumentOwner, id: string, statuses?: readonly DocumentStatus[]) {
    if (!isValidObjectId(id)) throw notFound();
    const doc = await guardedRead(
      this.model
        .findOne({ _id: id, userId: this.oid(owner.userId), status: statuses ? { $in: statuses } : { $nin: HIDDEN } })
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
    // The caller's own stale pending rows are purged first; only FRESH pending rows count toward the cap.
    await this.purgeStalePending(new Date(), owner.userId);
    const fresh = { userId: userOid, status: 'pending_upload' as const, createdAt: { $gte: new Date(Date.now() - STALE_PENDING_MS) } };
    if ((await guardedRead(this.model.countDocuments(fresh))) >= MAX_PENDING_PER_USER) {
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

  /**
   * Copy-on-complete: the presigned upload key stays writable for its 5 minutes, so it is never trusted after this call.
   * The bytes are sniffed at the upload key, copied server-side to a final key that no presigned policy can address,
   * the COPY is sniffed again, and only the final key is stored and used from then on.
   */
  async complete(owner: DocumentOwner, id: string): Promise<DocumentCompletedDto> {
    const state = await this.ownerState(owner.userId);
    const doc = await this.findOwn(owner, id);
    const view = (status: string) => documentCompletedSchema.parse({ id: String(doc._id), type: doc.type, status });

    // Idempotent: a document that already passed the check just answers with its state.
    if (doc.status === 'uploaded' || doc.status === 'approved') return view(doc.status);
    if (doc.status === 'rejected_content') throw new AppError('DOCUMENT_CONTENT_INVALID', 422);
    if (doc.status !== 'pending_upload') {
      throw doc.status === 'replaced' ? notFound() : new AppError('DOCUMENT_LOCKED', 409);
    }
    if (doc.createdAt.getTime() < Date.now() - STALE_PENDING_MS) throw new AppError('DOCUMENT_UPLOAD_EXPIRED', 409);
    StorageService.assertOwnKey(doc.key, owner.userId);

    const head = await this.storage.head(doc.key);
    if (!head) throw new AppError('DOCUMENT_NOT_UPLOADED', 409);

    const limit = (await this.settings.getDocumentLimits())[doc.type];
    if (head.size > limit.maxBytes || head.size > doc.declaredSize) {
      await this.rejectContent(doc, [doc.key], 'rejected_content');
      throw new AppError('DOCUMENT_TOO_LARGE', 422);
    }
    const allowed = limit.mime as readonly string[];
    const sniffed = await this.storage.sniff(doc.key);
    if (!sniffed || !allowed.includes(sniffed.mime) || sniffed.mime !== doc.declaredMime) {
      await this.rejectContent(doc, [doc.key], 'rejected_content');
      throw new AppError('DOCUMENT_CONTENT_INVALID', 422);
    }

    const finalKey = StorageService.newObjectKey(owner.userId, sniffed.ext, true);
    try {
      await this.storage.copy(doc.key, finalKey);
    } catch (err) {
      if (err instanceof AppError && err.details?.notFound === true) throw new AppError('DOCUMENT_NOT_UPLOADED', 409);
      throw err;
    }
    const copied = await this.storage.head(finalKey);
    const again = copied ? await this.storage.sniff(finalKey) : null;
    if (!copied || copied.size !== head.size || !again || again.mime !== sniffed.mime) {
      await this.rejectContent(doc, [doc.key, finalKey], 'rejected_content');
      throw new AppError('DOCUMENT_CONTENT_INVALID', 422);
    }

    // Lock + replace + flip. At most one live (uploaded|approved) row per (user,type) is guaranteed by the partial unique
    // index, independent of _id order; on E11000 (a concurrent complete flipped another row first) the sequence runs once more.
    const userOid = this.oid(owner.userId);
    let flipped = false;
    let replaced: Row[] = [];
    for (let attempt = 0; attempt < 2 && !flipped; attempt += 1) {
      const others = (await guardedRead(
        this.model.find({ userId: userOid, type: doc.type, _id: { $ne: doc._id }, status: { $in: ['uploaded', 'approved', 'rejected'] } }).lean(),
      )) as Row[];
      if (state.status === 'approved' && others.some((o) => o.status === 'approved')) {
        await this.rejectContent(doc, [doc.key, finalKey], 'deleting');
        throw new AppError('DOCUMENT_LOCKED', 409);
      }
      replaced = [];
      for (const o of others) {
        const r = await this.model.updateOne({ _id: o._id, userId: userOid, status: o.status }, { $set: { status: 'replaced' } });
        if (r.modifiedCount === 1) replaced.push(o);
      }
      try {
        const done = await this.model.findOneAndUpdate(
          { _id: doc._id, userId: userOid, status: 'pending_upload' },
          { $set: { status: 'uploaded', key: finalKey, sniffedMime: sniffed.mime, size: copied.size, uploadedAt: new Date() } },
          { returnDocument: 'after' },
        );
        if (!done) break; // lost a race with a concurrent complete / delete / purge
        flipped = true;
      } catch (err) {
        const dup = (err as { code?: number })?.code === 11000;
        if (!dup || attempt === 1) {
          await this.revertReplaced(replaced);
          await this.deleteObjectQuietly(finalKey);
          throw dup ? new AppError('CONFLICT', 409) : err;
        }
      }
    }
    if (!flipped) {
      // Never leave the previous live document replaced by a complete that did not happen.
      await this.revertReplaced(replaced);
      await this.deleteObjectQuietly(finalKey);
      const now = await this.findOwn(owner, id, ['uploaded', 'approved']);
      return view(now.status);
    }

    // The upload key is dead from here on; superseded files go too, except approved ones (retention for staff).
    await this.model.updateOne({ _id: doc._id }, { $set: { cleanupKeys: [doc.key] } });
    for (const o of replaced) {
      if (o.status !== 'approved') await this.model.updateOne({ _id: o._id, status: 'replaced' }, { $set: { cleanupKeys: [o.key] } });
    }
    await this.sweepCleanup(owner.userId);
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

  /** Tombstone first (`deleting`, conditional on the status we validated), then the object, then the row. */
  async remove(owner: DocumentOwner, id: string): Promise<void> {
    const state = await this.ownerState(owner.userId);
    const doc = await this.findOwn(owner, id, ['pending_upload', 'uploaded', 'rejected', 'rejected_content', 'approved']);
    if (!DELETABLE.includes(doc.status)) throw new AppError('DOCUMENT_LOCKED', 409);
    const tomb = await this.model.findOneAndUpdate(
      { _id: doc._id, userId: this.oid(owner.userId), status: doc.status },
      { $set: { status: 'deleting', cleanupKeys: [doc.key] } },
    );
    if (!tomb) throw new AppError('DOCUMENT_LOCKED', 409); // a concurrent approval/change wins over this delete
    await this.audit.record({
      actorId: owner.userId,
      actorRole: state.role,
      action: 'document.delete',
      targetType: 'document',
      targetId: String(doc._id),
      meta: { documentId: String(doc._id), type: doc.type },
      ...(owner.ip ? { ip: owner.ip } : {}),
    });
    // A storage failure propagates as 503 and leaves the tombstone; sweepCleanup retries it.
    await this.finishCleanup({ _id: doc._id, userId: doc.userId, type: doc.type, status: 'deleting', key: doc.key, cleanupKeys: [doc.key] });
  }

  /**
   * Claims stale `pending_upload` rows atomically (-> `purging`, remembering the object to delete) and then cleans them
   * up. `userId` limits it to one owner (createUploadUrl does that opportunistically). A storage failure leaves the
   * claimed row for the next run.
   */
  async purgeStalePending(now: Date = new Date(), userId?: string): Promise<{ purged: number; failed: number }> {
    const cutoff = new Date(now.getTime() - STALE_PENDING_MS);
    await this.model.collection.updateMany(
      { status: 'pending_upload', createdAt: { $lt: cutoff }, ...(userId ? { userId: this.oid(userId) } : {}) },
      [{ $set: { status: 'purging', cleanupKeys: ['$key'] } }],
    );
    const r = await this.sweepCleanup(userId);
    return { purged: r.cleaned, failed: r.failed };
  }

  /** Finishes every row that still has objects to delete (tombstones, purged uploads, rejected content, replaced files). */
  async sweepCleanup(userId?: string): Promise<{ cleaned: number; failed: number }> {
    const rows = (await this.model
      .find({ cleanupKeys: { $exists: true, $ne: [] }, ...(userId ? { userId: this.oid(userId) } : {}) })
      .limit(CLEANUP_BATCH)
      .lean()) as Row[];
    let cleaned = 0;
    let failed = 0;
    for (const r of rows) {
      try {
        await this.finishCleanup(r);
        cleaned += 1;
      } catch {
        failed += 1; // class name only: errors may embed storage endpoints
        this.logger.warn('document cleanup: one row skipped, it will be retried');
      }
    }
    return { cleaned, failed };
  }

  /** Deletes the row's pending objects (each key re-validated against the owner), then drops a tombstone or clears the list. */
  private async finishCleanup(row: Row): Promise<void> {
    for (const key of row.cleanupKeys ?? []) {
      StorageService.assertOwnKey(key, String(row.userId));
      await this.storage.delete(key);
    }
    if (row.status === 'deleting' || row.status === 'purging') await this.model.deleteOne({ _id: row._id, status: row.status });
    else await this.model.updateOne({ _id: row._id }, { $unset: { cleanupKeys: 1 } });
  }

  /**
   * Invalid content: the row is moved off `pending_upload` first (it can never become `uploaded`), then the objects are
   * removed. A storage failure surfaces as 503 and leaves the row with its cleanupKeys for the sweeper.
   */
  private async rejectContent(
    doc: { _id: unknown; userId: Types.ObjectId; type: DocumentType; key: string },
    keys: string[],
    status: 'rejected_content' | 'deleting',
  ): Promise<void> {
    const moved = await this.model.updateOne({ _id: doc._id, status: 'pending_upload' }, { $set: { status, cleanupKeys: keys } });
    if (moved.matchedCount === 0) {
      // The row was purged / deleted / completed by someone else meanwhile: just drop what this call created.
      for (const k of keys) await this.deleteObjectQuietly(k);
      throw notFound();
    }
    await this.finishCleanup({ _id: doc._id, userId: doc.userId, type: doc.type, status, key: doc.key, cleanupKeys: keys });
  }

  private async revertReplaced(rows: Row[]): Promise<void> {
    for (const o of rows) {
      try {
        await this.model.updateOne({ _id: o._id, status: 'replaced' }, { $set: { status: o.status } });
      } catch {
        this.logger.warn('could not restore a superseded document');
      }
    }
  }

  private async deleteObjectQuietly(key: string): Promise<void> {
    try {
      await this.storage.delete(key);
    } catch {
      this.logger.warn('document object delete failed; it is orphaned until cleanup');
    }
  }
}
