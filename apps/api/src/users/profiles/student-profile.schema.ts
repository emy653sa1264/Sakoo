import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';

@Schema({ collection: 'student_profiles', strict: true, timestamps: true })
export class StudentProfile {
  @Prop({ type: String, required: true, unique: true }) userId!: string;
  @Prop({ type: String }) clubName?: string;
}
export const StudentProfileSchema = SchemaFactory.createForClass(StudentProfile);
