import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Types } from 'mongoose';

/**
 * Sports. The built-in list (data/disciplines.json) is upserted as approved at startup; applicants can suggest their
 * own («رشتهٔ من در فهرست نیست»), which stay `pending` — usable only in that person's application — until an admin
 * approves an application that uses them.
 */
@Schema({ collection: 'disciplines', versionKey: false, timestamps: { createdAt: true, updatedAt: false } })
export class Discipline {
  @Prop({ type: String, required: true }) _id: string;
  @Prop({ required: true }) name: string;
  /** Comparison key (see `disciplineKey`), unique so the same sport is never added twice. */
  @Prop({ required: true, unique: true }) key: string;
  @Prop({ required: true, type: String }) status: 'approved' | 'pending';
  /** Everyone who suggested this pending sport; each of them may use it in their own application. */
  @Prop({ type: [Types.ObjectId], default: [] }) suggestedBy: Types.ObjectId[];
  /** Built-ins keep their file order; custom ones follow, by name. */
  @Prop() order?: number;
}
export const DisciplineSchema = SchemaFactory.createForClass(Discipline);
