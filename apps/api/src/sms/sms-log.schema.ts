import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import type { HydratedDocument } from 'mongoose';

export const SMS_STATUSES = ['queued', 'sent', 'failed', 'skipped_cap', 'skipped_opt_out', 'skipped_disabled'] as const;
export type SmsStatus = (typeof SMS_STATUSES)[number];

/** One row per SMS decision. The message text (and any OTP code) is never stored here. */
@Schema({ collection: 'sms_log', strict: true, timestamps: { createdAt: true, updatedAt: false } })
export class SmsLog {
  @Prop({ type: String, required: true }) eventCode!: string;
  @Prop({ type: String, required: true }) to!: string;
  @Prop({ type: String }) userId?: string;
  @Prop({ type: String, required: true, enum: SMS_STATUSES }) status!: SmsStatus;
  @Prop({ type: String }) dedupeKey?: string;
  @Prop({ type: Date }) scheduledFor?: Date;
  @Prop({ type: Date }) sentAt?: Date;
  @Prop({ type: String }) providerMessageId?: string;
  @Prop({ type: Number, default: 0 }) attempts!: number;
  @Prop({ type: String }) error?: string;
}
export type SmsLogDocument = HydratedDocument<SmsLog>;
export const SmsLogSchema = SchemaFactory.createForClass(SmsLog);
SmsLogSchema.index({ dedupeKey: 1 }, { unique: true, sparse: true });
SmsLogSchema.index({ to: 1, eventCode: 1, createdAt: -1 });
