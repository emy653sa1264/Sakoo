import { Controller, Get, HttpCode, Module, Param, Post, Query } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { z } from 'zod';
import { Notification, NotificationSchema } from './notification.schema.js';
import { NotificationsService } from './notifications.service.js';
import { NotificationsListener } from './notifications.listener.js';
import { DomainNotificationsListener } from './domain.listener.js';
import { Application, ApplicationSchema } from '../registrations/application.schema.js';
import { CurrentUser } from '../auth/current-user.decorator.js';
import type { UserDocument } from '../users/user.schema.js';
import { parse } from '../common/zod.js';

const ListQuery = z.object({
  unread: z.enum(['true', 'false']).optional().transform((v) => v === 'true'),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

/** In-app notification center for every signed-in user. */
@Controller('notifications')
export class NotificationsController {
  constructor(private readonly notifications: NotificationsService) {}

  @Get()
  list(@CurrentUser() user: UserDocument, @Query() query: unknown) {
    return this.notifications.list(user._id, parse(ListQuery, query));
  }

  @Get('unread-count')
  async unreadCount(@CurrentUser() user: UserDocument) {
    return { count: await this.notifications.unreadCount(user._id) };
  }

  @Post('read-all')
  @HttpCode(200)
  readAll(@CurrentUser() user: UserDocument) {
    return this.notifications.markAllRead(user._id);
  }

  @Post(':id/read')
  @HttpCode(200)
  read(@CurrentUser() user: UserDocument, @Param('id') id: string) {
    return this.notifications.markRead(user._id, id);
  }
}

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: Notification.name, schema: NotificationSchema },
      { name: Application.name, schema: ApplicationSchema },
    ]),
  ],
  providers: [NotificationsService, NotificationsListener, DomainNotificationsListener],
  controllers: [NotificationsController],
  exports: [NotificationsService],
})
export class NotificationsModule {}
