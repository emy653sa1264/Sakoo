import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Types, type HydratedDocument } from 'mongoose';
import { DOCUMENT_TYPES, type DocumentType } from '../settings/setting-schemas';

export const DOCUMENT_STATUSES = ['pending_upload', 'uploaded', 'rejected_content', 'approved', 'rejected', 'replaced'] as const;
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
  @Prop({ type: String, required: true }) key!: string;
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
