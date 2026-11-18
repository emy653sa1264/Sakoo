import { Body, Controller, Get, HttpCode, Param, Post, Query } from '@nestjs/common';
import { z } from 'zod';
import { BookingRejectInput, BookingStatus } from '@seko/shared';
import { Roles } from '../auth/roles.decorator.js';
import { CurrentUser } from '../auth/current-user.decorator.js';
import type { UserDocument } from '../users/user.schema.js';
import { parse } from '../common/zod.js';
import { BookingsService } from './bookings.service.js';

const OwnerQuery = z.object({
  status: z.enum(Object.values(BookingStatus) as [BookingStatus, ...BookingStatus[]]).optional(),
  spaceId: z.string().optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
});

/** Space owners (club managers, coaches): bookings of their own spaces only. Registered before `bookings/:id`. */
@Controller('bookings/owner')
@Roles('club_manager', 'coach')
export class OwnerBookingsController {
  constructor(private readonly bookings: BookingsService) {}

  @Get()
  list(@CurrentUser() user: UserDocument, @Query() query: unknown) {
    return this.bookings.listOwner(user, parse(OwnerQuery, query));
  }

  @Post(':id/confirm')
  @HttpCode(200)
  confirm(@CurrentUser() user: UserDocument, @Param('id') id: string) {
    return this.bookings.confirm(user, id);
  }

  @Post(':id/reject')
  @HttpCode(200)
  reject(@CurrentUser() user: UserDocument, @Param('id') id: string, @Body() body: unknown) {
    return this.bookings.reject(user, id, parse(BookingRejectInput, body).reason);
  }
}
