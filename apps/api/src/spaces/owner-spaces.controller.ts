import { Body, Controller, Get, HttpCode, Param, Patch, Post } from '@nestjs/common';
import { SpaceActiveInput, SpaceInput, SpacePatch } from '@seko/shared';
import { Roles } from '../auth/roles.decorator.js';
import { CurrentUser } from '../auth/current-user.decorator.js';
import type { UserDocument } from '../users/user.schema.js';
import { parse } from '../common/zod.js';
import { SpacesService } from './spaces.service.js';

/** Space owners: sport-club managers and coaches manage only their own spaces. */
@Controller('spaces/mine')
@Roles('club_manager', 'coach')
export class OwnerSpacesController {
  constructor(private readonly spaces: SpacesService) {}

  @Post()
  create(@CurrentUser() user: UserDocument, @Body() body: unknown) {
    return this.spaces.create(user, parse(SpaceInput, body));
  }

  @Get()
  list(@CurrentUser() user: UserDocument) {
    return this.spaces.listMine(user);
  }

  @Get(':id')
  one(@CurrentUser() user: UserDocument, @Param('id') id: string) {
    return this.spaces.getMine(user, id);
  }

  @Patch(':id')
  update(@CurrentUser() user: UserDocument, @Param('id') id: string, @Body() body: unknown) {
    return this.spaces.update(user, id, parse(SpacePatch, body));
  }

  @Post(':id/active')
  @HttpCode(200)
  active(@CurrentUser() user: UserDocument, @Param('id') id: string, @Body() body: unknown) {
    return this.spaces.setActive(user, id, parse(SpaceActiveInput, body).active);
  }
}
