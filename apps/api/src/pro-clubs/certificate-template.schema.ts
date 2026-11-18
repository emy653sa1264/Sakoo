import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { type HydratedDocument, Schema as MongooseSchema, type Types } from 'mongoose';
import type { CertificatePreset, IndicatorType } from '@seko/shared';

@Schema({ _id: false })
export class TemplateIndicator {
  @Prop({ required: true }) key: string;
  @Prop({ required: true }) label: string;
  @Prop({ required: true, type: String }) type: IndicatorType;
  @Prop() unit?: string;
  @Prop({ required: true }) order: number;
}
export const TemplateIndicatorSchema = SchemaFactory.createForClass(TemplateIndicator);

/** Default certificate template of one (pro club × discipline): theme preset + the indicators asked at issue time. */
@Schema({ timestamps: true, collection: 'certificate_templates' })
export class CertificateTemplate {
  @Prop({ type: MongooseSchema.Types.ObjectId, required: true }) clubId: Types.ObjectId;
  @Prop({ required: true }) disciplineId: string;
  @Prop({ required: true, type: String, default: 'classic' }) preset: CertificatePreset;
  @Prop({ required: true }) primaryColor: string;
  @Prop({ required: true }) accentColor: string;
  @Prop({ type: String, default: null }) logoFileId: string | null;
  @Prop({ required: true }) heading: string;
  @Prop({ default: '' }) bodyText: string;
  @Prop({ type: [TemplateIndicatorSchema], default: [] }) indicators: TemplateIndicator[];
  @Prop({ type: MongooseSchema.Types.ObjectId }) createdBy?: Types.ObjectId;
  @Prop({ type: MongooseSchema.Types.ObjectId }) updatedBy?: Types.ObjectId;
}
export type CertificateTemplateDocument = HydratedDocument<CertificateTemplate>;
export const CertificateTemplateSchema = SchemaFactory.createForClass(CertificateTemplate);
CertificateTemplateSchema.index({ clubId: 1, disciplineId: 1 }, { unique: true });
