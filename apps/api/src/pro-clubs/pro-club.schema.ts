import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import type { HydratedDocument } from 'mongoose';

/** A professional club (کلوب حرفه‌ای), e.g. «کلوب ۱۸۰ درجه‌ای‌ها». Managed by the super admin. */
@Schema({ timestamps: true, collection: 'proclubs' })
export class ProClub {
  @Prop({ required: true, unique: true }) slug: string;
  @Prop({ required: true }) title: string;
  @Prop() englishTitle?: string;
  @Prop({ required: true }) description: string;
  /** Toman. */
  @Prop({ required: true }) fee: number;
  @Prop({ required: true, unique: true }) certificatePrefix: string;
  @Prop({ required: true }) level: string;
  @Prop({ type: [String], default: [] }) requirements: string[];
  @Prop({ type: [String], default: [] }) videoStandards: string[];
  @Prop({ required: true, default: 7 }) reviewDays: number;
  @Prop({ required: true, default: false, index: true }) published: boolean;
}
export type ProClubDocument = HydratedDocument<ProClub>;
export const ProClubSchema = SchemaFactory.createForClass(ProClub);

export const toProClubDto = (c: ProClubDocument) => ({
  id: c.id as string,
  slug: c.slug,
  title: c.title,
  englishTitle: c.englishTitle,
  description: c.description,
  fee: c.fee,
  certificatePrefix: c.certificatePrefix,
  level: c.level,
  requirements: c.requirements,
  videoStandards: c.videoStandards,
  reviewDays: c.reviewDays,
  published: c.published,
});
