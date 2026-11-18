import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { type HydratedDocument, Types } from 'mongoose';

/** A judge (داور) the admin can put on a video's panel. Judges are a managed list, not accounts. */
@Schema({ timestamps: true, collection: 'clubjudges' })
export class ClubJudge {
  @Prop({ required: true }) name: string;
  @Prop({ required: true, default: true, index: true }) active: boolean;
  @Prop({ type: Types.ObjectId }) createdBy?: Types.ObjectId;
}
export type ClubJudgeDocument = HydratedDocument<ClubJudge>;
export const ClubJudgeSchema = SchemaFactory.createForClass(ClubJudge);

export const toJudgeDto = (j: ClubJudgeDocument) => ({ id: j.id as string, name: j.name, active: j.active });
