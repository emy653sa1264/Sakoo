import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { type HydratedDocument, Schema as MongooseSchema, type Types } from 'mongoose';
import type { CoachShareKind, CoachShareRule, RevenueBeneficiaryKind } from '@seko/shared';

/** An admin-managed party (the business owner, another person or an organisation) who earns a share of purchases. */
@Schema({ collection: 'revenue_beneficiaries', timestamps: true, minimize: false })
export class RevenueBeneficiary {
  @Prop({ required: true, trim: true }) name: string;
  @Prop({ required: true, type: String }) kind: RevenueBeneficiaryKind;
  /** The user whose wallet is credited. */
  @Prop({ type: MongooseSchema.Types.ObjectId, required: true, index: true }) userId: Types.ObjectId;
  /** Switch off to pause every share of this beneficiary without losing its rules. */
  @Prop({ required: true, default: true }) active: boolean;
  @Prop({ type: Object, default: {} }) rules: Partial<Record<CoachShareKind, CoachShareRule>>;
  createdAt: Date;
  updatedAt: Date;
}
export type RevenueBeneficiaryDocument = HydratedDocument<RevenueBeneficiary>;
export const RevenueBeneficiarySchema = SchemaFactory.createForClass(RevenueBeneficiary);
