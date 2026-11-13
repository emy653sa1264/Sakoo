import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';

@Schema({ collection: 'club_manager_profiles', strict: true, timestamps: true })
export class ClubManagerProfile {
  @Prop({ type: String, required: true, unique: true }) userId!: string;
  @Prop({ type: String }) clubName?: string;
  @Prop({ type: String }) licenseNumber?: string;
  @Prop({ type: Date }) licenseIssuedAt?: Date;
  @Prop({ type: Date }) licenseExpiresAt?: Date;
}
export const ClubManagerProfileSchema = SchemaFactory.createForClass(ClubManagerProfile);
