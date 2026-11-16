import { Body, Controller, Get, Param, Post, Put, Query } from '@nestjs/common';
import { z } from 'zod';
import { AttendanceInput, DateParam } from '@seko/shared';
import { Roles } from '../auth/roles.decorator.js';
import { CurrentUser } from '../auth/current-user.decorator.js';
import type { UserDocument } from '../users/user.schema.js';
import { parse } from '../common/zod.js';
import { SessionsService } from './sessions.service.js';
import { isValidDate } from './tehran.js';

export const ValidDate = DateParam.refine(isValidDate, { message: 'تاریخ معتبر نیست.' });
const DayQuery = z.object({ date: ValidDate.optional() });
const RangeQuery = z.object({ from: ValidDate.optional(), to: ValidDate.optional() });
const time = z.string().regex(/^([01][0-9]|2[0-3]):[0-5][0-9]$/);
const OpenInput = z
  .object({ date: ValidDate, start: time.optional(), end: time.optional() })
  .refine((s) => !s.start || !s.end || s.start < s.end, { message: 'ساعت پایان باید بعد از شروع باشد.', path: ['end'] });

@Controller('coach')
@Roles('coach')
export class CoachSessionsController {
  constructor(private readonly sessions: SessionsService) {}

  @Get('sessions')
  day(@CurrentUser() user: UserDocument, @Query() query: unknown) {
    return this.sessions.day(user._id, parse(DayQuery, query).date);
  }

  @Get('sessions/:id')
  get(@CurrentUser() user: UserDocument, @Param('id') id: string) {
    return this.sessions.get(user._id, id);
  }

  @Put('sessions/:id/attendance')
  record(@CurrentUser() user: UserDocument, @Param('id') id: string, @Body() body: unknown) {
    return this.sessions.record(user._id, id, parse(AttendanceInput, body));
  }

  @Post('classes/:id/sessions')
  open(@CurrentUser() user: UserDocument, @Param('id') id: string, @Body() body: unknown) {
    return this.sessions.open(user._id, id, parse(OpenInput, body));
  }

  @Get('classes/:id/sessions')
  list(@CurrentUser() user: UserDocument, @Param('id') id: string, @Query() query: unknown) {
    return this.sessions.listForClass(user._id, id, parse(RangeQuery, query));
  }
}
