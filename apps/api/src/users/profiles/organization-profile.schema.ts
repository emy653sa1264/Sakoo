import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';

@Schema({ collection: 'organization_profiles', strict: true, timestamps: true })
export class OrganizationProfile {
  @Prop({ type: String, required: true, unique: true }) userId!: string;
  @Prop({ type: String }) legalName?: string;
  @Prop({ type: String }) nationalEntityId?: string;
  @Prop({ type: String }) registrationNumber?: string;
  @Prop({ type: String }) representativeName?: string;
  @Prop({ type: String }) representativeTitle?: string;
}
export const OrganizationProfileSchema = SchemaFactory.createForClass(OrganizationProfile);
