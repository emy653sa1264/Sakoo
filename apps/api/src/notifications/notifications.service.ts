import { Injectable, Logger } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { type Model, Types, isValidObjectId } from 'mongoose';
import type { NotificationType } from '@seko/shared';
import { Notification, toNotificationDto } from './notification.schema.js';
import { AppException } from '../common/errors.js';

export interface NotificationInput {
  type: NotificationType;
  title: string;
  body?: string;
  link?: string;
  data?: Record<string, unknown>;
}

type Id = string | Types.ObjectId;
const oid = (id: Id) => new Types.ObjectId(String(id));

@Injectable()
export class NotificationsService {
  private readonly log = new Logger(NotificationsService.name);

  constructor(@InjectModel(Notification.name) private readonly notifications: Model<Notification>) {}

  async notify(userId: Id, input: NotificationInput): Promise<void> {
    await this.notifications.create({ userId: oid(userId), ...input });
  }

  async notifyMany(userIds: Id[], input: NotificationInput): Promise<void> {
    const unique = [...new Set(userIds.map(String))];
    if (!unique.length) return;
    await this.notifications.insertMany(unique.map((u) => ({ userId: oid(u), ...input })));
  }

  /** Fire-and-forget variant for side effects that must never fail the main request. */
  notifyQuietly(userIds: Id[], input: NotificationInput): void {
    this.notifyMany(userIds, input).catch((e) => this.log.error(`notify failed: ${e}`));
  }

  async list(userId: Id, q: { unread?: boolean; page: number; limit: number }) {
    const base = { userId: oid(userId) };
    const filter = q.unread ? { ...base, readAt: { $exists: false } } : base;
    const [items, total, unreadCount] = await Promise.all([
      this.notifications
        .find(filter)
        .sort({ createdAt: -1, _id: -1 })
        .skip((q.page - 1) * q.limit)
        .limit(q.limit)
        .exec(),
      this.notifications.countDocuments(filter),
      this.unreadCount(userId),
    ]);
    return { items: items.map(toNotificationDto), total, unreadCount };
  }

  unreadCount(userId: Id): Promise<number> {
    return this.notifications.countDocuments({ userId: oid(userId), readAt: { $exists: false } });
  }

  async markRead(userId: Id, id: string) {
    const filter = { _id: isValidObjectId(id) ? oid(id) : null, userId: oid(userId) };
    if (!filter._id) throw notFound();
    await this.notifications.updateOne({ ...filter, readAt: { $exists: false } }, { $set: { readAt: new Date() } });
    const n = await this.notifications.findOne(filter).exec();
    if (!n) throw notFound();
    return toNotificationDto(n);
  }

  /** Marks the user's unread notifications of one type whose `data` matches (e.g. a message thread once opened). */
  async markReadWhere(userId: Id, type: NotificationType, data: Record<string, unknown>) {
    const match = Object.fromEntries(Object.entries(data).map(([k, v]) => [`data.${k}`, v]));
    await this.notifications.updateMany({ userId: oid(userId), type, readAt: { $exists: false }, ...match }, { $set: { readAt: new Date() } });
  }

  async markAllRead(userId: Id) {
    const r = await this.notifications.updateMany({ userId: oid(userId), readAt: { $exists: false } }, { $set: { readAt: new Date() } });
    return { updated: r.modifiedCount };
  }
}

const notFound = () => new AppException('NOTIFICATION_NOT_FOUND', 'اعلان یافت نشد.', 404);
