import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';

@Schema({ collection: 'referee_profiles', strict: true, timestamps: true })
export class RefereeProfile {
  @Prop({ type: String, required: true, unique: true }) userId!: string;
  @Prop({ type: String }) level?: string;
  @Prop({ type: Number }) yearsOfExperience?: number;
  @Prop({ type: String }) refereeCertificateNumber?: string;
}
export const RefereeProfileSchema = SchemaFactory.createForClass(RefereeProfile);
