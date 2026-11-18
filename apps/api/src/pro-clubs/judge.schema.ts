import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { type HydratedDocument, Types } from 'mongoose';

/** A judge (داور) the admin can put on a video's panel. Judges are a managed list, not accounts. */
@Schema({ timestamps: true, collection: 'clubjudges' })
export class ClubJudge {
  @Prop({ required: true }) name: string;
  @Prop({ required: true, default: true, index: true }) active: boolean;
  @Prop({ type: Types.ObjectId }) createdBy?: Types.ObjectId;
  /** Linked account: the fee is credited to this user's wallet. Without it the fee is only recorded as owed. */
  @Prop({ type: Types.ObjectId }) userId?: Types.ObjectId;
  @Prop() mobile?: string;
  /** Toman per approved evaluation; absent = the platform default. */
  @Prop() fee?: number;
}
export type ClubJudgeDocument = HydratedDocument<ClubJudge>;
export const ClubJudgeSchema = SchemaFactory.createForClass(ClubJudge);

export const toJudgeDto = (j: ClubJudgeDocument, defaultFee = 0) => ({
  id: j.id as string,
  name: j.name,
  active: j.active,
  ...(j.mobile ? { mobile: j.mobile } : {}),
  ...(j.fee !== undefined && j.fee !== null ? { fee: j.fee } : {}),
  effectiveFee: j.fee ?? defaultFee,
});

/** Platform-wide default judge fee (one document, key `judging`). */
@Schema({ collection: 'clubjudgeconfig' })
export class ClubJudgeConfig {
  @Prop({ required: true, unique: true }) key: string;
  @Prop({ required: true, default: 0 }) defaultFee: number;
}
export const ClubJudgeConfigSchema = SchemaFactory.createForClass(ClubJudgeConfig);
