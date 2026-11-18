import { Controller, Get, Param, Query, UseGuards } from '@nestjs/common';
import { z } from 'zod';
import { SpaceSearchQuery } from '@seko/shared';
import { Public } from '../auth/public.decorator.js';
import { PublicRateLimitGuard } from '../common/public-rate-limit.guard.js';
import { parse } from '../common/zod.js';
import { SpacesService } from './spaces.service.js';
import { SlotsService } from '../bookings/slots.service.js';
import { isValidDate, tehranDate } from '../training/tehran.js';

const AvailabilityQuery = z.object({
  from: z.string().refine(isValidDate, 'تاریخ معتبر نیست.').optional(),
  days: z.coerce.number().int().min(1).max(14).default(7),
});

/** Token-free marketplace: published spaces only. */
@Public()
@UseGuards(PublicRateLimitGuard)
@Controller('spaces')
export class PublicSpacesController {
  constructor(
    private readonly spaces: SpacesService,
    private readonly slots: SlotsService,
  ) {}

  @Get()
  list(@Query() query: unknown) {
    return this.spaces.search(parse(SpaceSearchQuery, query));
  }

  @Get(':id/availability')
  availability(@Param('id') id: string, @Query() query: unknown) {
    const q = parse(AvailabilityQuery, query);
    return this.slots.availability(id, q.from ?? tehranDate(), q.days);
  }

  @Get(':id')
  one(@Param('id') id: string) {
    return this.spaces.publicGet(id);
  }
}
