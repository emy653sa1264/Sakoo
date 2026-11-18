import { Controller, Get, Param, Query, UseGuards } from '@nestjs/common';
import { OfferPublicQuery } from '@seko/shared';
import { Public } from '../auth/public.decorator.js';
import { PublicRateLimitGuard } from '../common/public-rate-limit.guard.js';
import { parse } from '../common/zod.js';
import { OffersService } from './offers.service.js';

/** Token-free discounted offers: active, unexpired offers of published spaces only. */
@Public()
@UseGuards(PublicRateLimitGuard)
@Controller()
export class PublicOffersController {
  constructor(private readonly offers: OffersService) {}

  @Get('offers')
  list(@Query() query: unknown) {
    return this.offers.publicList(parse(OfferPublicQuery, query));
  }

  @Get('spaces/:id/offers')
  forSpace(@Param('id') id: string) {
    return this.offers.publicForSpace(id);
  }
}
