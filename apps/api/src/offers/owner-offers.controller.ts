import { Body, Controller, Get, HttpCode, Param, Patch, Post } from '@nestjs/common';
import { OfferInput, OfferPatch } from '@seko/shared';
import { Roles } from '../auth/roles.decorator.js';
import { CurrentUser } from '../auth/current-user.decorator.js';
import type { UserDocument } from '../users/user.schema.js';
import { parse } from '../common/zod.js';
import { OffersService } from './offers.service.js';

/** Space owners manage discount offers on their own spaces only. */
@Controller('offers/mine')
@Roles('club_manager', 'coach')
export class OwnerOffersController {
  constructor(private readonly offers: OffersService) {}

  @Post()
  create(@CurrentUser() user: UserDocument, @Body() body: unknown) {
    return this.offers.create(user, parse(OfferInput, body));
  }

  @Get()
  list(@CurrentUser() user: UserDocument) {
    return this.offers.listMine(user);
  }

  @Patch(':id')
  update(@CurrentUser() user: UserDocument, @Param('id') id: string, @Body() body: unknown) {
    return this.offers.update(user, id, parse(OfferPatch, body));
  }

  @Post(':id/pause')
  @HttpCode(200)
  pause(@CurrentUser() user: UserDocument, @Param('id') id: string) {
    return this.offers.pause(user, id);
  }

  @Post(':id/activate')
  @HttpCode(200)
  activate(@CurrentUser() user: UserDocument, @Param('id') id: string) {
    return this.offers.activate(user, id);
  }
}
