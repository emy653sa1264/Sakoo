import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Types, type HydratedDocument } from 'mongoose';
import { DOCUMENT_TYPES, type DocumentType } from '../settings/setting-schemas';

/**
 * pending_upload: row + presigned target issued; uploaded/approved: LIVE (at most one per user+type, enforced by a partial
 * unique index); rejected: staff rejected; rejected_content: failed the size/content check (object removed);
 * replaced: superseded (an approved one keeps its object as a retention copy for staff, never destroyed by the user);
 * deleting/purging: tombstones, invisible to users, whose object `cleanupKeys` are removed by the sweeper.
 */
export const DOCUMENT_STATUSES = ['pending_upload', 'uploaded', 'rejected_content', 'approved', 'rejected', 'replaced', 'deleting', 'purging'] as const;
export type DocumentStatus = (typeof DOCUMENT_STATUSES)[number];

/**
 * Identity papers. The row holds NO national ID, mobile or other PII; `key` (the storage object key) is internal and
 * never returned to a client.
 */
@Schema({ collection: 'documents', strict: true, timestamps: true })
export class DocumentRecord {
  @Prop({ type: Types.ObjectId, required: true }) userId!: Types.ObjectId;
  @Prop({ type: String, required: true, enum: DOCUMENT_TYPES }) type!: DocumentType;
  @Prop({ type: String, required: true, enum: DOCUMENT_STATUSES }) status!: DocumentStatus;
  /** Storage key: the presigned upload key while pending_upload, the server-made FINAL key (copy) from `uploaded` on. */
  @Prop({ type: String, required: true }) key!: string;
  /** Object keys still to be deleted from storage (tombstones, rejected content, purged uploads). */
  @Prop({ type: [String], default: undefined }) cleanupKeys?: string[];
  @Prop({ type: String, required: true }) declaredMime!: string;
  @Prop({ type: Number, required: true }) declaredSize!: number;
  @Prop({ type: String, required: true }) originalNameSafe!: string;
  @Prop({ type: String }) sniffedMime?: string;
  @Prop({ type: Number }) size?: number;
  @Prop({ type: Date }) uploadedAt?: Date;
  @Prop({ type: String }) rejectReason?: string;
  @Prop({ type: String }) reviewedBy?: string;
  @Prop({ type: Date }) reviewedAt?: Date;
  createdAt!: Date;
  updatedAt!: Date;
}

export type DocumentRecordDocument = HydratedDocument<DocumentRecord>;
export const DocumentRecordSchema = SchemaFactory.createForClass(DocumentRecord);
DocumentRecordSchema.index({ userId: 1, type: 1, status: 1 });
DocumentRecordSchema.index({ key: 1 }, { unique: true });
DocumentRecordSchema.index({ status: 1, createdAt: 1 }); // stale pending_upload purge
// At most ONE live (uploaded|approved) document per user and type. Staff approval (Task 14) flips uploaded -> approved in place.
DocumentRecordSchema.index({ userId: 1, type: 1 }, { unique: true, partialFilterExpression: { status: { $in: ['uploaded', 'approved'] } }, name: 'one_live_per_user_type' });
DocumentRecordSchema.index({ cleanupKeys: 1 }, { sparse: true }); // sweeper
