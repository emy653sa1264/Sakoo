import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Types } from 'mongoose';

/** One row per user per Tehran day with a sign-in (password, OTP or session refresh): the admin «کاربران فعال» count. */
@Schema({ collection: 'login_days', versionKey: false })
export class LoginDay {
  @Prop({ type: Types.ObjectId, required: true }) userId: Types.ObjectId;
  /** YYYY-MM-DD in Asia/Tehran. */
  @Prop({ required: true }) day: string;
}
export const LoginDaySchema = SchemaFactory.createForClass(LoginDay);
LoginDaySchema.index({ userId: 1, day: 1 }, { unique: true });
LoginDaySchema.index({ day: 1 });
