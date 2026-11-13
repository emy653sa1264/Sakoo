import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';

@Schema({ collection: 'trainer_profiles', strict: true, timestamps: true })
export class TrainerProfile {
  @Prop({ type: String, required: true, unique: true }) userId!: string;
  @Prop({ type: String }) level?: string;
  @Prop({ type: Number }) yearsOfExperience?: number;
  @Prop({ type: String }) clubName?: string;
}
export const TrainerProfileSchema = SchemaFactory.createForClass(TrainerProfile);
