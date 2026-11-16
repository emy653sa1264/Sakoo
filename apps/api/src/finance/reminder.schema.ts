import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Types } from 'mongoose';

/** Last payment reminder sent for one class × student × Jalali month (rate limit: one per 24 h). */
@Schema({ collection: 'tuition_reminders', timestamps: { createdAt: true, updatedAt: false } })
export class TuitionReminder {
  @Prop({ type: Types.ObjectId, required: true }) classId: Types.ObjectId;
  @Prop({ type: Types.ObjectId, required: true }) studentId: Types.ObjectId;
  @Prop({ required: true }) period: string;
  @Prop({ type: Types.ObjectId, required: true, index: true }) coachId: Types.ObjectId;
  @Prop({ required: true }) sentAt: Date;
  @Prop({ required: true, default: 0 }) count: number;
}
export const TuitionReminderSchema = SchemaFactory.createForClass(TuitionReminder);
TuitionReminderSchema.index({ classId: 1, studentId: 1, period: 1 }, { unique: true });

/** A reminder for the same fee is allowed again after this long. */
export const REMINDER_INTERVAL_MS = 24 * 3_600_000;
