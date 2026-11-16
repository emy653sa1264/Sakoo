import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { type HydratedDocument, Schema as MSchema, Types } from 'mongoose';
import type { NotificationType } from '@seko/shared';

@Schema({ timestamps: { createdAt: true, updatedAt: false } })
export class Notification {
  @Prop({ type: Types.ObjectId, required: true }) userId: Types.ObjectId;
  @Prop({ required: true, type: String }) type: NotificationType;
  @Prop({ required: true }) title: string;
  @Prop() body?: string;
  /** In-app route to open (web paths, e.g. /coach/students). */
  @Prop() link?: string;
  @Prop({ type: MSchema.Types.Mixed }) data?: Record<string, unknown>;
  @Prop() readAt?: Date;
  createdAt: Date;
}
export type NotificationDocument = HydratedDocument<Notification>;
export const NotificationSchema = SchemaFactory.createForClass(Notification);
NotificationSchema.index({ userId: 1, createdAt: -1 });
NotificationSchema.index({ userId: 1, readAt: 1 });

export function toNotificationDto(n: NotificationDocument) {
  return {
    id: n.id,
    type: n.type,
    title: n.title,
    body: n.body,
    link: n.link,
    data: n.data,
    read: !!n.readAt,
    createdAt: n.createdAt,
  };
}
