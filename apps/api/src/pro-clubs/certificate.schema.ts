import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { type HydratedDocument, Types } from 'mongoose';
import type { CertificateIndicatorValue, CertificateStatus, CertificateTheme } from '@seko/shared';

/** Official SEKO certificate (never a skill badge). Holder data is a snapshot taken at issue time. */
@Schema({ timestamps: true, collection: 'certificates' })
export class Certificate {
  @Prop({ required: true, unique: true }) code: string;
  @Prop({ type: Types.ObjectId, required: true, unique: true }) membershipId: Types.ObjectId;
  @Prop({ type: Types.ObjectId, required: true, index: true }) userId: Types.ObjectId;
  @Prop({ type: Types.ObjectId, required: true }) clubId: Types.ObjectId;
  @Prop({ required: true }) holderName: string;
  @Prop({ required: true }) clubTitle: string;
  @Prop({ required: true }) clubSlug: string;
  @Prop({ required: true }) disciplineId: string;
  @Prop({ required: true }) disciplineName: string;
  @Prop({ required: true }) level: string;
  @Prop({ required: true }) issuedAt: Date;
  @Prop({ type: Types.ObjectId, required: true }) issuedBy: Types.ObjectId;
  @Prop({ required: true, type: String, default: 'active' }) status: CertificateStatus;
  /** Template snapshot taken at issue time (absent on certificates issued before templates existed). */
  @Prop({ type: Object }) theme?: CertificateTheme;
  @Prop({ type: [Object] }) indicators?: CertificateIndicatorValue[];
  @Prop() revokedAt?: Date;
  @Prop() revokeReason?: string;
}
export type CertificateDocument = HydratedDocument<Certificate>;
export const CertificateSchema = SchemaFactory.createForClass(Certificate);

/** Monotonic sequences (e.g. certificate serial per prefix). */
@Schema({ collection: 'counters' })
export class Counter {
  @Prop({ required: true, unique: true }) key: string;
  @Prop({ required: true, default: 0 }) seq: number;
}
export const CounterSchema = SchemaFactory.createForClass(Counter);
