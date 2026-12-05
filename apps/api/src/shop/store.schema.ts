import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { type HydratedDocument, Types } from 'mongoose';

/** A seller's shop front, created when their seller application is approved (one per owner). */
@Schema({ timestamps: true })
export class Store {
  @Prop({ type: Types.ObjectId, required: true, unique: true }) ownerId: Types.ObjectId;
  @Prop({ required: true }) name: string;
  /** Stable public address `/shop/store/:slug`; never changes after creation. */
  @Prop({ required: true, unique: true }) slug: string;
  @Prop({ default: '' }) description: string;
  @Prop({ type: Types.ObjectId }) logoFileId?: Types.ObjectId;
  @Prop({ required: true }) provinceId: string;
  @Prop({ required: true }) cityId: string;
  /** false = deactivated by the admin: its products disappear from the shop. */
  @Prop({ required: true, default: true, index: true }) active: boolean;
  /** From the contract signed with this seller; absent = the general seller commission. Never public. */
  @Prop() commissionPercent?: number;
  @Prop({ default: '' }) contractNumber: string;
  @Prop({ default: '' }) contractDate: string;
  @Prop({ type: Types.ObjectId }) contractFileId?: Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}
export type StoreDocument = HydratedDocument<Store>;
export const StoreSchema = SchemaFactory.createForClass(Store);

export const toStoreTerms = (s: StoreDocument) => ({
  commissionPercent: s.commissionPercent ?? null,
  contractNumber: s.contractNumber ?? '',
  contractDate: s.contractDate ?? '',
  contractFileId: s.contractFileId ? String(s.contractFileId) : null,
});

export const toStoreDto = (s: StoreDocument, cityName?: string) => ({
  id: s.id,
  name: s.name,
  slug: s.slug,
  description: s.description,
  logoFileId: s.logoFileId ? String(s.logoFileId) : undefined,
  provinceId: s.provinceId,
  cityId: s.cityId,
  ...(cityName !== undefined ? { cityName } : {}),
  active: s.active,
  createdAt: s.createdAt,
});
