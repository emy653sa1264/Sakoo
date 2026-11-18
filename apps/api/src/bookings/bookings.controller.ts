import { Body, Controller, Get, HttpCode, Param, Post, Query } from '@nestjs/common';
import { z } from 'zod';
import { BookingCancelInput, BookingCreateInput, BookingPayInput, BookingQuoteInput, BookingStatus } from '@seko/shared';
import { PricingService } from '../pricing/pricing.service.js';
import { CurrentUser } from '../auth/current-user.decorator.js';
import type { UserDocument } from '../users/user.schema.js';
import { parse } from '../common/zod.js';
import { BookingsService } from './bookings.service.js';

const MineQuery = z.object({
  status: z.enum(Object.values(BookingStatus) as [BookingStatus, ...BookingStatus[]]).optional(),
  tab: z.enum(['upcoming', 'past', 'cancelled']).optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
});

/** Customer side: any signed-in user except the super admin books, pays and cancels their own bookings. */
@Controller('bookings')
export class BookingsController {
  constructor(
    private readonly bookings: BookingsService,
    private readonly pricing: PricingService,
  ) {}

  @Post()
  create(@CurrentUser() user: UserDocument, @Body() body: unknown) {
    return this.bookings.create(user, parse(BookingCreateInput, body));
  }

  /** Prices a slot (offer and optional coupon) without reserving anything. */
  @Post('quote')
  quote(@CurrentUser() user: UserDocument, @Body() body: unknown) {
    this.bookings.assertCustomer(user);
    return this.pricing.quote(parse(BookingQuoteInput, body), user);
  }

  @Get('mine')
  mine(@CurrentUser() user: UserDocument, @Query() query: unknown) {
    this.bookings.assertCustomer(user);
    return this.bookings.listMine(user, parse(MineQuery, query));
  }

  @Get(':id')
  one(@CurrentUser() user: UserDocument, @Param('id') id: string) {
    return this.bookings.get(user, id);
  }

  @Post(':id/pay')
  @HttpCode(200)
  pay(@CurrentUser() user: UserDocument, @Param('id') id: string, @Body() body: unknown) {
    return this.bookings.pay(user, id, parse(BookingPayInput, body).payWith);
  }

  @Post(':id/cancel')
  @HttpCode(200)
  cancel(@CurrentUser() user: UserDocument, @Param('id') id: string, @Body() body: unknown) {
    return this.bookings.cancel(user, id, parse(BookingCancelInput, body ?? {}).reason);
  }
}
