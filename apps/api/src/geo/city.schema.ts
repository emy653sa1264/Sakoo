import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Schema as MongooseSchema, Types } from 'mongoose';

@Schema({ collection: 'geo_cities', versionKey: false })
export class City {
  /** Stable dataset id; absent for cities added in the admin panel. */
  @Prop({ type: Number }) code?: number;
  @Prop({ type: MongooseSchema.Types.ObjectId, required: true, index: true }) provinceId!: Types.ObjectId;
  @Prop({ type: String, required: true }) name!: string;
  @Prop({ type: String, required: true }) searchKey!: string;
}
export const CitySchema = SchemaFactory.createForClass(City);
CitySchema.index({ code: 1 }, { unique: true, partialFilterExpression: { code: { $type: 'number' } } });
CitySchema.index({ provinceId: 1, name: 1 }, { unique: true });
CitySchema.index({ provinceId: 1, searchKey: 1 }, { unique: true });
