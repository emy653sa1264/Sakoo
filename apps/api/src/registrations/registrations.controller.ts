import { Body, Controller, Get, Param, Patch, Post, Query } from '@nestjs/common';
import { z } from 'zod';
import { RoleApplicationInput } from '@seko/shared';
import { RegistrationsService, toApplicationDto } from './registrations.service.js';
import { CurrentUser } from '../auth/current-user.decorator.js';
import type { UserDocument } from '../users/user.schema.js';
import { parse } from '../common/zod.js';
import { AppException } from '../common/errors.js';
import { SettingsService } from '../settings/settings.module.js';

@Controller('registrations')
export class RegistrationsController {
  constructor(
    private readonly registrations: RegistrationsService,
    private readonly settings: SettingsService,
  ) {}

  @Post()
  async submit(@CurrentUser() user: UserDocument, @Body() body: unknown) {
    const input = parse(RoleApplicationInput, body);
    if (!(await this.settings.get()).registrationOpen[input.role]) {
      throw new AppException('REGISTRATION_CLOSED', 'ثبت‌نام این نقش در حال حاضر بسته است.', 403);
    }
    const app = await this.registrations.submit(user, input);
    return { id: app.id, trackingCode: app.trackingCode, status: app.status };
  }

  /** The caller's own name and national id for prefilling a new role's form (never anyone else's). */
  @Get('identity')
  identity(@CurrentUser() user: UserDocument) {
    return this.registrations.identity(user);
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
