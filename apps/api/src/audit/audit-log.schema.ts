import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import type { HydratedDocument } from 'mongoose';

@Schema({ collection: 'audit_logs', strict: true, timestamps: { createdAt: true, updatedAt: false } })
export class AuditLog {
  @Prop({ type: String, default: null }) actorId!: string | null;
  @Prop({ type: String, default: null }) actorRole!: string | null;
  @Prop({ type: String, required: true }) action!: string;
  @Prop({ type: String, required: true }) targetType!: string;
  @Prop({ type: String, default: null }) targetId!: string | null;
  @Prop({ type: Object, default: undefined }) meta?: Record<string, unknown>;
  @Prop({ type: String }) ip?: string;
  createdAt!: Date;
}

export type AuditLogDocument = HydratedDocument<AuditLog>;
export const AuditLogSchema = SchemaFactory.createForClass(AuditLog);
AuditLogSchema.index({ createdAt: -1 });
AuditLogSchema.index({ targetType: 1, targetId: 1 });
AuditLogSchema.index({ actorId: 1, createdAt: -1 });
