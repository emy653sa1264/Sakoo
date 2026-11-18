import { Body, Controller, Get, HttpCode, Param, Post, Query } from '@nestjs/common';
import { z } from 'zod';
import { BookingCancelInput, BookingStatus } from '@seko/shared';
import { Roles } from '../auth/roles.decorator.js';
import { CurrentUser } from '../auth/current-user.decorator.js';
import type { UserDocument } from '../users/user.schema.js';
import { parse } from '../common/zod.js';
import { BookingsService } from './bookings.service.js';

const AdminQuery = z.object({
  status: z.enum(Object.values(BookingStatus) as [BookingStatus, ...BookingStatus[]]).optional(),
  q: z.string().trim().max(80).optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
});

/** All bookings (super admin): search and cancel with a full refund. */
@Controller('admin/bookings')
@Roles('super_admin')
export class AdminBookingsController {
  constructor(private readonly bookings: BookingsService) {}

  @Get()
  list(@Query() query: unknown) {
    return this.bookings.listAdmin(parse(AdminQuery, query));
  }

  @Post(':id/cancel')
  @HttpCode(200)
  cancel(@CurrentUser() admin: UserDocument, @Param('id') id: string, @Body() body: unknown) {
    return this.bookings.adminCancel(admin, id, parse(BookingCancelInput, body ?? {}).reason);
  }
}
