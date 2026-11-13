import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Schema as MongooseSchema } from 'mongoose';

@Schema({ collection: 'settings', versionKey: false })
export class Setting {
  @Prop({ type: String, required: true, unique: true }) key!: string;
  @Prop({ type: MongooseSchema.Types.Mixed }) value!: unknown;
  @Prop({ type: String }) updatedBy?: string;
  @Prop({ type: Date }) updatedAt?: Date;
}
export const SettingSchema = SchemaFactory.createForClass(Setting);
