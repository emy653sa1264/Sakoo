import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { type HydratedDocument, Types } from 'mongoose';
import type { CommissionOverrideScope, EarningStatus } from '@seko/shared';

/**
 * Immutable earnings ledger: one row per paid space booking (unique `bookingId`). The amounts never change after
 * insert; only `status` moves (pending -> settled | void).
 */
@Schema({ collection: 'space_earnings', timestamps: true })
export class SpaceEarning {
  @Prop({ type: Types.ObjectId, required: true, unique: true }) bookingId: Types.ObjectId;
  @Prop({ type: Types.ObjectId, required: true }) ownerId: Types.ObjectId;
  @Prop({ type: Types.ObjectId, required: true }) spaceId: Types.ObjectId;
  @Prop({ required: true }) spaceName: string;
  /** Booking date (Tehran) and start time, for display. */
  @Prop({ required: true }) date: string;
  @Prop({ required: true }) start: string;
  @Prop({ required: true }) gross: number;
  @Prop({ required: true }) commissionPercent: number;
  @Prop({ required: true }) commissionAmount: number;
  @Prop({ required: true }) ownerAmount: number;
  @Prop({ required: true, type: String }) basis: string;
  @Prop({ required: true, type: String, default: 'pending' }) status: EarningStatus;
  @Prop({ required: true }) paidAt: Date;
  /** The owner is credited once this instant has passed. */
  @Prop({ required: true }) sessionEndsAt: Date;
  @Prop() settledAt?: Date;
  @Prop() voidedAt?: Date;
  createdAt: Date;
}
export type SpaceEarningDocument = HydratedDocument<SpaceEarning>;
export const SpaceEarningSchema = SchemaFactory.createForClass(SpaceEarning);
SpaceEarningSchema.index({ ownerId: 1, paidAt: -1 });
SpaceEarningSchema.index({ status: 1, sessionEndsAt: 1 });
SpaceEarningSchema.index({ paidAt: -1 });

/** A commission percent that replaces the platform one for one space or one owner (club manager / coach). */
@Schema({ collection: 'commission_overrides', timestamps: true })
export class CommissionOverride {
  @Prop({ required: true, type: String }) scope: CommissionOverrideScope;
  @Prop({ type: Types.ObjectId, required: true }) targetId: Types.ObjectId;
  @Prop({ required: true }) percent: number;
  updatedAt: Date;
}
export const CommissionOverrideSchema = SchemaFactory.createForClass(CommissionOverride);
CommissionOverrideSchema.index({ scope: 1, targetId: 1 }, { unique: true });
