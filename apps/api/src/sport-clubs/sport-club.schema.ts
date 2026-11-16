import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { type HydratedDocument, Types } from 'mongoose';

/** A sport club / gym (باشگاه) run by one approved club manager. Not a professional club. */
@Schema({ timestamps: true, collection: 'sportclubs' })
export class SportClub {
  @Prop({ type: Types.ObjectId, required: true, unique: true }) managerId: Types.ObjectId;
  @Prop({ required: true }) name: string;
  @Prop({ required: true }) searchName: string;
  @Prop({ required: true, index: true }) provinceId: string;
  @Prop({ required: true }) cityId: string;
  @Prop() address?: string;
  @Prop() phone?: string;
  @Prop({ type: [String], default: [] }) disciplines: string[];
  @Prop() description?: string;
  /** Approved coaches (user ids) working at this club. A coach may work at several clubs. */
  @Prop({ type: [Types.ObjectId], default: [], index: true }) coachIds: Types.ObjectId[];
  /** Coaches invited by code who have not accepted yet. Their students stay hidden until they accept. */
  @Prop({ type: [Types.ObjectId], default: [], index: true }) pendingCoachIds: Types.ObjectId[];
}
export type SportClubDocument = HydratedDocument<SportClub>;
export const SportClubSchema = SchemaFactory.createForClass(SportClub);
