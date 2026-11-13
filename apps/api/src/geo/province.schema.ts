import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';

@Schema({ collection: 'geo_provinces', versionKey: false })
export class Province {
  @Prop({ type: Number, required: true, unique: true }) code!: number;
  @Prop({ type: String, required: true, unique: true }) name!: string;
  @Prop({ type: String, required: true }) searchKey!: string;
}
export const ProvinceSchema = SchemaFactory.createForClass(Province);
