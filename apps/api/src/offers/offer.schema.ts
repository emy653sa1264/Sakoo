import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { type HydratedDocument, Types } from 'mongoose';
import type { OfferStatus } from '@seko/shared';

/** A discounted offer on one exact slot range of a published space. */
@Schema({ timestamps: { createdAt: true, updatedAt: false }, collection: 'space_offers' })
export class SpaceOffer {
  @Prop({ type: Types.ObjectId, required: true }) spaceId: Types.ObjectId;
  @Prop({ type: Types.ObjectId, required: true }) ownerId: Types.ObjectId;
  @Prop({ required: true }) date: string;
  @Prop({ required: true }) start: string;
  @Prop({ required: true }) end: string;
  @Prop({ required: true }) units: number;
  @Prop({ required: true }) originalPrice: number;
  @Prop({ required: true }) discountPercent: number;
  @Prop({ required: true }) discountAmount: number;
  @Prop({ required: true }) finalPrice: number;
  @Prop({ required: true }) expiresAt: Date;
  @Prop({ required: true, type: String, default: 'active' }) status: OfferStatus;
  @Prop() description?: string;
  createdAt: Date;
}
export type SpaceOfferDocument = HydratedDocument<SpaceOffer>;
export const SpaceOfferSchema = SchemaFactory.createForClass(SpaceOffer);
SpaceOfferSchema.index({ spaceId: 1, date: 1, start: 1, status: 1 });
SpaceOfferSchema.index({ ownerId: 1, createdAt: -1 });
SpaceOfferSchema.index({ status: 1, expiresAt: 1 });
