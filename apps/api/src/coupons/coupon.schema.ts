import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { type HydratedDocument, Types } from 'mongoose';
import type { CouponDiscountType, CouponService, CouponStatus } from '@seko/shared';

/** A promotional coupon. Discount math lives in the pricing module; this holds eligibility rules and usage. */
@Schema({ timestamps: true, collection: 'coupons' })
export class Coupon {
  @Prop({ required: true, unique: true }) code: string;
  @Prop({ required: true }) campaignName: string;
  @Prop({ required: true, type: String }) discountType: CouponDiscountType;
  @Prop({ required: true }) discountValue: number;
  @Prop({ type: Number, default: null }) minimumBookingAmount: number | null;
  @Prop({ type: Number, default: null }) maximumDiscountAmount: number | null;
  @Prop({ required: true }) startAt: Date;
  @Prop({ required: true }) expiresAt: Date;
  @Prop({ type: Number, default: null }) totalUsageLimit: number | null;
  @Prop({ required: true, default: 1 }) perCustomerLimit: number;
  @Prop({ type: [String], default: [] }) applicableServices: CouponService[];
  @Prop({ type: [String], default: [] }) applicableSportIds: string[];
  @Prop({ type: [String], default: [] }) applicableSpaceIds: string[];
  @Prop({ type: [Types.ObjectId], default: [] }) eligibleCustomerIds: Types.ObjectId[];
  @Prop({ default: false }) allowStacking: boolean;
  @Prop({ required: true, type: String, default: 'active' }) status: CouponStatus;
  @Prop({ required: true, default: 0 }) usedCount: number;
  @Prop() batchId?: string;
  @Prop({ type: Types.ObjectId }) createdBy?: Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}
export type CouponDocument = HydratedDocument<Coupon>;
export const CouponSchema = SchemaFactory.createForClass(Coupon);
CouponSchema.index({ status: 1, expiresAt: 1 });
CouponSchema.index({ createdAt: -1 });

/** How many times each customer has used a coupon (reserved or kept). */
@Schema({ collection: 'coupon_usages' })
export class CouponUsage {
  @Prop({ type: Types.ObjectId, required: true }) couponId: Types.ObjectId;
  @Prop({ type: Types.ObjectId, required: true }) customerId: Types.ObjectId;
  @Prop({ required: true, default: 0 }) count: number;
}
export const CouponUsageSchema = SchemaFactory.createForClass(CouponUsage);
CouponUsageSchema.index({ couponId: 1, customerId: 1 }, { unique: true });

/** One reservation per booking; unique on bookingId makes redeem idempotent and release exactly-once. */
@Schema({ timestamps: { createdAt: true, updatedAt: false }, collection: 'coupon_redemptions' })
export class CouponRedemption {
  @Prop({ type: Types.ObjectId, required: true }) couponId: Types.ObjectId;
  @Prop({ type: String, required: true, unique: true }) bookingId: string;
  @Prop({ type: Types.ObjectId, required: true }) customerId: Types.ObjectId;
  /** Discount actually granted on the booking (toman); set at checkout. */
  @Prop({ type: Number, default: 0 }) discount: number;
  @Prop({ type: Date, default: null }) releasedAt: Date | null;
  createdAt: Date;
}
export const CouponRedemptionSchema = SchemaFactory.createForClass(CouponRedemption);
CouponRedemptionSchema.index({ couponId: 1, createdAt: -1 });
