import { Controller, Get, Param, Query } from '@nestjs/common';
import { SpaceSearchQuery } from '@seko/shared';
import { Public } from '../auth/public.decorator.js';
import { parse } from '../common/zod.js';
import { SpacesService } from './spaces.service.js';

/** Token-free marketplace: published spaces only. */
@Public()
@Controller('spaces')
export class PublicSpacesController {
  constructor(private readonly spaces: SpacesService) {}

  @Get()
  list(@Query() query: unknown) {
    return this.spaces.search(parse(SpaceSearchQuery, query));
  }

  @Get(':id')
  one(@Param('id') id: string) {
    return this.spaces.publicGet(id);
  }
}
