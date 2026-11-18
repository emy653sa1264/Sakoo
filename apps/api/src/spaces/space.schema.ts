import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { type HydratedDocument, Types } from 'mongoose';
import type { PricingType, SpaceStatus } from '@seko/shared';

@Schema({ _id: false })
class WindowEntry {
  @Prop({ required: true }) day: number;
  @Prop({ required: true }) start: string;
  @Prop({ required: true }) end: string;
}
const WindowEntrySchema = SchemaFactory.createForClass(WindowEntry);

/** A training space (فضای تمرینی) offered by a sport club or a coach. */
@Schema({ timestamps: true, collection: 'spaces' })
export class Space {
  @Prop({ type: Types.ObjectId, required: true }) ownerId: Types.ObjectId;
  @Prop({ required: true, type: String }) ownerKind: 'club' | 'coach';
  @Prop({ type: Types.ObjectId }) clubId?: Types.ObjectId;
  @Prop({ required: true }) ownerName: string;
  @Prop() clubName?: string;

  @Prop({ required: true }) name: string;
  @Prop({ required: true }) sportId: string;
  @Prop() description?: string;
  @Prop({ required: true }) address: string;
  @Prop({ required: true }) provinceId: string;
  @Prop({ required: true }) cityId: string;
  @Prop({ type: { lat: Number, lng: Number }, _id: false }) location?: { lat: number; lng: number };
  @Prop({ type: [String], default: [] }) imageFileIds: string[];
  @Prop({ type: [String], default: [] }) equipment: string[];
  @Prop({ required: true }) capacity: number;
  @Prop({ required: true, type: String }) pricingType: PricingType;
  @Prop({ required: true }) basePrice: number;
  @Prop({ type: [WindowEntrySchema], default: [] }) schedule: { day: number; start: string; end: string }[];

  @Prop({ required: true, type: String, default: 'pending' }) status: SpaceStatus;
  @Prop() rejectionReason?: string;
  @Prop() publishedAt?: Date;
  @Prop({ required: true }) searchName: string;
  createdAt: Date;
  updatedAt: Date;
}
export type SpaceDocument = HydratedDocument<Space>;
export const SpaceSchema = SchemaFactory.createForClass(Space);
SpaceSchema.index({ status: 1, sportId: 1, cityId: 1 });
SpaceSchema.index({ ownerId: 1 });
SpaceSchema.index({ searchName: 1 });
