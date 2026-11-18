import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Types } from 'mongoose';

/** Append-only record of an admin or financial change. Never store secrets here. */
@Schema({ collection: 'audit_logs', timestamps: { createdAt: true, updatedAt: false } })
export class AuditLog {
  @Prop({ type: Types.ObjectId, default: null }) actorId: Types.ObjectId | null;
  @Prop({ required: true }) actorRole: string;
  @Prop({ required: true }) action: string;
  @Prop({ required: true }) entity: string;
  @Prop({ required: true }) entityId: string;
  @Prop({ type: Object, default: {} }) changes: Record<string, { before: unknown; after: unknown }>;
  createdAt: Date;
}
export const AuditLogSchema = SchemaFactory.createForClass(AuditLog);
AuditLogSchema.index({ entity: 1, createdAt: -1 });
AuditLogSchema.index({ actorId: 1, createdAt: -1 });
