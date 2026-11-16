import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { type HydratedDocument, Types } from 'mongoose';

/** One text message in the thread between a parent and their child's coach (pair = parentId × coachId). */
@Schema({ timestamps: { createdAt: true, updatedAt: false }, collection: 'messages' })
export class Message {
  @Prop({ type: Types.ObjectId, required: true }) parentId: Types.ObjectId;
  @Prop({ type: Types.ObjectId, required: true }) coachId: Types.ObjectId;
  @Prop({ type: Types.ObjectId, required: true }) senderId: Types.ObjectId;
  @Prop({ type: Types.ObjectId, required: true }) recipientId: Types.ObjectId;
  @Prop({ required: true, maxlength: 1000 }) body: string;
  @Prop() readAt?: Date;
  createdAt: Date;
}
export type MessageDocument = HydratedDocument<Message>;
export const MessageSchema = SchemaFactory.createForClass(Message);
MessageSchema.index({ parentId: 1, coachId: 1, _id: -1 });
MessageSchema.index({ recipientId: 1, readAt: 1 });

export const toMessageDto = (m: Pick<Message, 'senderId' | 'body' | 'createdAt' | 'readAt'> & { _id: Types.ObjectId }, me: Types.ObjectId) => ({
  id: String(m._id),
  body: m.body,
  fromMe: m.senderId.equals(me),
  createdAt: m.createdAt,
  ...(m.readAt ? { readAt: m.readAt } : {}),
});
