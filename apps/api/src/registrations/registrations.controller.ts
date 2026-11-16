import { Body, Controller, Get, Param, Patch, Post, Query } from '@nestjs/common';
import { z } from 'zod';
import { RoleApplicationInput } from '@seko/shared';
import { RegistrationsService, toApplicationDto } from './registrations.service.js';
import { CurrentUser } from '../auth/current-user.decorator.js';
import type { UserDocument } from '../users/user.schema.js';
import { parse } from '../common/zod.js';

@Controller('registrations')
export class RegistrationsController {
  constructor(private readonly registrations: RegistrationsService) {}

  @Post()
  async submit(@CurrentUser() user: UserDocument, @Body() body: unknown) {
    const app = await this.registrations.submit(user, parse(RoleApplicationInput, body));
    return { id: app.id, trackingCode: app.trackingCode, status: app.status };
  }

  @Get('mine')
  async mine(@CurrentUser() user: UserDocument) {
    return (await this.registrations.mine(user)).map(toApplicationDto);
  }

  @Patch(':id')
  async resubmit(@CurrentUser() user: UserDocument, @Param('id') id: string, @Body() body: unknown) {
    const patch = parse(z.record(z.string(), z.unknown()), body ?? {});
    return toApplicationDto(await this.registrations.resubmit(user, id, patch));
  }
}

const CoachSearch = z.object({
  q: z.string().max(60).optional(),
  disciplineId: z.string().optional(),
  provinceId: z.string().optional(),
  cityId: z.string().optional(),
});

@Controller('coaches')
export class CoachesController {
  constructor(private readonly registrations: RegistrationsService) {}

  @Get('search')
  search(@Query() query: unknown) {
    return this.registrations.searchCoaches(parse(CoachSearch, query));
  }
}
