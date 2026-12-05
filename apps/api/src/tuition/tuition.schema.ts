import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { type HydratedDocument, Types } from 'mongoose';
import { toPersianDigits } from '@seko/shared';
import { JALALI_MONTHS, jalali, jalaliMonthStart } from '../training/tehran.js';

/** Monthly class fee of one student for one Jalali month (`period` = "YYYY-MM", e.g. "1405-08"). */
@Schema({ timestamps: true, collection: 'tuition_payments' })
export class TuitionPayment {
  @Prop({ type: Types.ObjectId, required: true }) classId: Types.ObjectId;
  @Prop({ type: Types.ObjectId, required: true, index: true }) coachId: Types.ObjectId;
  @Prop({ type: Types.ObjectId, required: true, index: true }) studentId: Types.ObjectId;
  @Prop({ required: true }) period: string;
  /** Toman. */
  @Prop({ required: true, min: 1 }) amount: number;
  @Prop({ required: true, type: String, default: 'pending' }) status: 'pending' | 'paid';
  @Prop({ type: String }) method?: 'wallet' | 'gateway';
  @Prop({ type: Types.ObjectId }) payerId?: Types.ObjectId;
  @Prop() paymentId?: string;
  @Prop() paidAt?: Date;
  /** The coach's share, fixed when paid; absent on older payments (they got the full amount). */
  @Prop() coachAmount?: number;
  createdAt: Date;
}
export type TuitionPaymentDocument = HydratedDocument<TuitionPayment>;
export const TuitionPaymentSchema = SchemaFactory.createForClass(TuitionPayment);
TuitionPaymentSchema.index({ classId: 1, studentId: 1, period: 1 }, { unique: true });

export const toTuitionDto = (t: TuitionPaymentDocument) => ({
  id: t.id as string,
  classId: String(t.classId),
  studentId: String(t.studentId),
  coachId: String(t.coachId),
  period: t.period,
  periodName: periodName(t.period),
  amount: t.amount,
  status: t.status,
  method: t.method,
  paymentId: t.paymentId,
  paidAt: t.paidAt,
});

/** Tuition for month M is due on day 10 of M; it is overdue from day 11. */
export const TUITION_DUE_DAY = 10;

const pad = (n: number) => String(n).padStart(2, '0');
/** Jalali period ("YYYY-MM") of a Tehran calendar date, optionally `back` months earlier. */
export function periodOf(date: string, back = 0): string {
  const j = jalali(jalaliMonthStart(date, back));
  return `${j.y}-${pad(j.m)}`;
}
/** `"1405-08"` → `"آبان ۱۴۰۵"` (Persian digits: it lands in notifications, ledger and gateway descriptions). */
export function periodName(period: string): string {
  const [y, m] = period.split('-').map(Number);
  return `${JALALI_MONTHS[m - 1]} ${toPersianDigits(String(y))}`;
}
