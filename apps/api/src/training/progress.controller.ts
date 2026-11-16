import { Body, Controller, Get, Param, Post } from '@nestjs/common';
import { BadgeInput, ProgressInput } from '@seko/shared';
import { Roles } from '../auth/roles.decorator.js';
import { CurrentUser } from '../auth/current-user.decorator.js';
import type { UserDocument } from '../users/user.schema.js';
import { parse } from '../common/zod.js';
import { ProgressService } from './progress.service.js';
import { RosterService } from './roster.service.js';

@Controller('coach/students/:id')
@Roles('coach')
export class CoachProgressController {
  constructor(
    private readonly progress: ProgressService,
    private readonly roster: RosterService,
  ) {}

  @Post('progress')
  record(@CurrentUser() user: UserDocument, @Param('id') id: string, @Body() body: unknown) {
    return this.progress.record(user._id, id, parse(ProgressInput, body));
  }

  @Get('progress')
  list(@CurrentUser() user: UserDocument, @Param('id') id: string) {
    return this.progress.listForCoach(user._id, id);
  }

  @Get('progress/:skillKey')
  async one(@CurrentUser() user: UserDocument, @Param('id') id: string, @Param('skillKey') skillKey: string) {
    return this.progress.one(await this.roster.assertStudentOf(user._id, id), skillKey);
  }

  @Post('badges')
  badge(@CurrentUser() user: UserDocument, @Param('id') id: string, @Body() body: unknown) {
    return this.progress.awardManual(user._id, id, parse(BadgeInput, body));
  }
}
