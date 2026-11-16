import { Body, Controller, Get, Module, Param, Post, Query } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { isValidObjectId } from 'mongoose';
import { z } from 'zod';
import { Message, MessageSchema } from './message.schema.js';
import { MessagesService } from './messages.service.js';
import { ParentLink, ParentLinkSchema } from '../training/training.schemas.js';
import { TrainingModule } from '../training/training.module.js';
import { NotificationsModule } from '../notifications/notifications.module.js';
import { CurrentUser } from '../auth/current-user.decorator.js';
import { Roles } from '../auth/roles.decorator.js';
import type { UserDocument } from '../users/user.schema.js';
import { parse } from '../common/zod.js';

const SendBody = z.object({
  body: z
    .string({ error: 'متن پیام را بنویسید.' })
    .trim()
    .min(1, 'متن پیام را بنویسید.')
    .max(1000, 'پیام حداکثر ۱۰۰۰ نویسه است.'),
});
const PageQuery = z.object({
  before: z.string().refine(isValidObjectId, 'شناسهٔ پیام معتبر نیست.').optional(),
  limit: z.coerce.number().int().min(1).max(100).default(30),
});

/** A parent's threads with the coaches of their linked children. */
@Controller('parent/messages')
@Roles('parent')
export class ParentMessagesController {
  constructor(private readonly messages: MessagesService) {}

  @Get('threads')
  threads(@CurrentUser() user: UserDocument) {
    return this.messages.threads('parent', user._id);
  }

  @Get('threads/:coachId')
  thread(@CurrentUser() user: UserDocument, @Param('coachId') coachId: string, @Query() query: unknown) {
    return this.messages.thread('parent', user._id, coachId, parse(PageQuery, query));
  }

  @Post('threads/:coachId')
  send(@CurrentUser() user: UserDocument, @Param('coachId') coachId: string, @Body() body: unknown) {
    return this.messages.send('parent', user._id, coachId, parse(SendBody, body).body);
  }
}

/** A coach's threads with the parents of their students. */
@Controller('coach/messages')
@Roles('coach')
export class CoachMessagesController {
  constructor(private readonly messages: MessagesService) {}

  @Get('threads')
  threads(@CurrentUser() user: UserDocument) {
    return this.messages.threads('coach', user._id);
  }

  @Get('threads/:parentId')
  thread(@CurrentUser() user: UserDocument, @Param('parentId') parentId: string, @Query() query: unknown) {
    return this.messages.thread('coach', user._id, parentId, parse(PageQuery, query));
  }

  @Post('threads/:parentId')
  send(@CurrentUser() user: UserDocument, @Param('parentId') parentId: string, @Body() body: unknown) {
    return this.messages.send('coach', user._id, parentId, parse(SendBody, body).body);
  }
}

/** Unread message count for the nav badge (any signed-in user; 0 without a parent/coach role). */
@Controller('messages')
export class MessagesController {
  constructor(private readonly messages: MessagesService) {}

  @Get('unread-count')
  async unreadCount(@CurrentUser() user: UserDocument) {
    const sides = (['parent', 'coach'] as const).filter((s) => user.roles.some((r) => r.role === s && r.status === 'approved'));
    return { count: await this.messages.unreadCount(user._id, [...sides]) };
  }
}

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: Message.name, schema: MessageSchema },
      { name: ParentLink.name, schema: ParentLinkSchema },
    ]),
    TrainingModule,
    NotificationsModule,
  ],
  providers: [MessagesService],
  controllers: [ParentMessagesController, CoachMessagesController, MessagesController],
})
export class MessagesModule {}
