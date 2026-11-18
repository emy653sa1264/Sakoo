import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { type HydratedDocument, Types } from 'mongoose';
import type { BookingPaymentStatus, BookingPrice, BookingStatus } from '@seko/shared';

@Schema({ _id: false })
class PriceEntry {
  @Prop({ required: true }) originalPrice: number;
  @Prop({ required: true, default: 0 }) clubDiscount: number;
  @Prop({ required: true, default: 0 }) couponDiscount: number;
  @Prop({ required: true, default: 0 }) totalDiscount: number;
  @Prop({ required: true }) finalPayable: number;
  @Prop() couponApplied?: boolean;
  @Prop({ type: String }) couponSkippedReason?: 'stacking_disabled' | 'no_effect';
}
const PriceEntrySchema = SchemaFactory.createForClass(PriceEntry);

/** A customer's booking of a training space. Slot exclusivity lives in `booking_slots`, not here. */
@Schema({ timestamps: true, collection: 'bookings' })
export class Booking {
  @Prop({ type: Types.ObjectId, required: true }) spaceId: Types.ObjectId;
  @Prop({ required: true }) spaceName: string;
  @Prop() clubName?: string;
  @Prop({ type: Types.ObjectId, required: true }) ownerId: Types.ObjectId;
  @Prop({ type: Types.ObjectId, required: true }) customerId: Types.ObjectId;
  @Prop({ required: true }) customerName: string;
  /** Gregorian YYYY-MM-DD in Asia/Tehran. */
  @Prop({ required: true }) date: string;
  @Prop({ required: true }) start: string;
  @Prop({ required: true }) end: string;
  @Prop({ required: true }) durationMinutes: number;
  @Prop({ required: true }) startsAt: Date;
  @Prop({ required: true }) endsAt: Date;
  @Prop({ type: PriceEntrySchema, required: true }) price: BookingPrice;
  /** The discount offer this booking used (Phase 3); the price breakdown above is what was charged. */
  @Prop({ type: Types.ObjectId }) offerId?: Types.ObjectId;
  /** The coupon this booking redeemed (Phase 4); stays used after payment, released only if never paid. */
  @Prop({ type: Types.ObjectId }) couponId?: Types.ObjectId;
  @Prop({ required: true, type: String, default: 'pending' }) status: BookingStatus;
  @Prop({ required: true, type: String, default: 'unpaid' }) paymentStatus: BookingPaymentStatus;
  @Prop({ type: String }) payWith?: 'wallet' | 'gateway';
  @Prop({ type: Types.ObjectId }) paymentId?: Types.ObjectId;
  @Prop() holdExpiresAt?: Date;
  @Prop() paidAt?: Date;
  /** Commission fixed at payment time (Phase 5): later percent changes never touch it. */
  @Prop() commissionPercent?: number;
  @Prop() commissionAmount?: number;
  @Prop() ownerEarning?: number;
  @Prop() refundAmount?: number;
  @Prop() cancelledAt?: Date;
  @Prop() cancelReason?: string;
  @Prop() rejectionReason?: string;
  createdAt: Date;
  updatedAt: Date;
}
export type BookingDocument = HydratedDocument<Booking>;
export const BookingSchema = SchemaFactory.createForClass(Booking);
BookingSchema.index({ customerId: 1, createdAt: -1 });
BookingSchema.index({ ownerId: 1, createdAt: -1 });
BookingSchema.index({ spaceId: 1, date: 1 });
BookingSchema.index({ status: 1, holdExpiresAt: 1 });

/** One row per reserved slot; the unique `key` is the lock (inserting it IS the reservation). */
@Schema({ collection: 'booking_slots' })
export class BookingSlot {
  @Prop({ required: true, unique: true }) key: string;
  @Prop({ type: Types.ObjectId, required: true, index: true }) bookingId: Types.ObjectId;
  @Prop({ type: Types.ObjectId, required: true }) spaceId: Types.ObjectId;
  @Prop({ required: true }) date: string;
  @Prop({ required: true }) start: string;
}
export type BookingSlotDocument = HydratedDocument<BookingSlot>;
export const BookingSlotSchema = SchemaFactory.createForClass(BookingSlot);
BookingSlotSchema.index({ spaceId: 1, date: 1 });
