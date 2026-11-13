import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';

@Schema({ collection: 'sports', versionKey: false })
export class Sport {
  @Prop({ type: String, required: true, unique: true }) name!: string;
  @Prop({ type: String, required: true, unique: true }) searchKey!: string;
  @Prop({ type: String, required: true, unique: true }) slug!: string;
  @Prop({ type: Boolean, required: true, default: true }) active!: boolean;
  @Prop({ type: Number, required: true, default: 0 }) order!: number;
}
export const SportSchema = SchemaFactory.createForClass(Sport);
