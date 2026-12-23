import { Body, Controller, Delete, Get, HttpCode, Module, Param, Post, Put, Query } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { z } from 'zod';
import { AddClubCoachInput, AnnouncementInput, SportClubProfileInput } from '@seko/shared';
import { SportClub, SportClubSchema } from './sport-club.schema.js';
import { SportClubsService } from './sport-clubs.service.js';
import { ClubAnnouncement, ClubAnnouncementSchema, ClubReportsService } from './club-reports.service.js';
import { NotificationsModule } from '../notifications/notifications.module.js';
import { Application, ApplicationSchema } from '../registrations/application.schema.js';
import { CoachLink, CoachLinkSchema } from '../training/training.schemas.js';
import { UsersModule } from '../users/users.module.js';
import { Roles } from '../auth/roles.decorator.js';
import { CurrentUser } from '../auth/current-user.decorator.js';
import type { UserDocument } from '../users/user.schema.js';
import { parse } from '../common/zod.js';

const StudentQuery = z.object({ coachId: z.string().optional(), q: z.string().max(60).optional() });
/** How many Jalali months ago (0 = this month). */
const MonthQuery = z.object({ back: z.coerce.number().int().min(0).max(11).default(0) });
const FinanceQuery = z.object({ months: z.enum(['1', '3', '6', '12']).default('6') });
const JoinsQuery = z.object({ days: z.enum(['30', '90', '365']).default('30') });
const OrgClubsQuery = z.object({ cityId: z.string().optional(), q: z.string().max(60).optional() });

/** Club manager panel (پنل مدیر باشگاه): own club profile and roster only. */
@Controller('club')
@Roles('club_manager')
export class ClubManagerController {
  constructor(
    private readonly clubs: SportClubsService,
    private readonly reports: ClubReportsService,
  ) {}

  @Get('classes') classes(@CurrentUser() user: UserDocument) {
    return this.reports.classes(user);
  }
  @Get('programs') programs(@CurrentUser() user: UserDocument) {
    return this.reports.programs(user);
  }
  @Get('attendance') attendance(@CurrentUser() user: UserDocument, @Query() query: unknown) {
    return this.reports.attendance(user, parse(MonthQuery, query).back);
  }
  @Get('progress') progress(@CurrentUser() user: UserDocument) {
    return this.reports.progress(user);
  }
  @Get('finance') finance(@CurrentUser() user: UserDocument, @Query() query: unknown) {
    return this.reports.finance(user, Number(parse(FinanceQuery, query).months));
  }
  @Get('registrations') joins(@CurrentUser() user: UserDocument, @Query() query: unknown) {
    return this.reports.joins(user, Number(parse(JoinsQuery, query).days));
  }
  @Get('announcements') announcements(@CurrentUser() user: UserDocument) {
    return this.reports.announcementList(user);
  }
  @Post('announcements') announce(@CurrentUser() user: UserDocument, @Body() body: unknown) {
    return this.reports.announce(user, parse(AnnouncementInput, body));
  }

  @Get('profile')
  profile(@CurrentUser() user: UserDocument) {
    return this.clubs.profile(user);
  }

  @Put('profile')
  upsert(@CurrentUser() user: UserDocument, @Body() body: unknown) {
    return this.clubs.upsertProfile(user, parse(SportClubProfileInput, body));
  }

  @Get('coaches')
  coaches(@CurrentUser() user: UserDocument) {
    return this.clubs.coaches(user);
  }

  @Post('coaches')
  addCoach(@CurrentUser() user: UserDocument, @Body() body: unknown) {
    return this.clubs.addCoach(user, parse(AddClubCoachInput, body).coachCode);
  }

  @Delete('coaches/:coachId')
  @HttpCode(204)
  async removeCoach(@CurrentUser() user: UserDocument, @Param('coachId') coachId: string) {
    await this.clubs.removeCoach(user, coachId);
  }

  @Get('students')
  students(@CurrentUser() user: UserDocument, @Query() query: unknown) {
    return this.clubs.students(user, parse(StudentQuery, query));
  }
}

/** Legal entity panel (پنل اشخاص حقوقی): read-only oversight of clubs in the organization's province. */
@Controller('org')
@Roles('legal_entity')
export class OrgController {
  constructor(
    private readonly clubs: SportClubsService,
    private readonly reports: ClubReportsService,
  ) {}

  @Get('profile') profile(@CurrentUser() user: UserDocument) {
    return this.clubs.orgProfile(user);
  }
  @Get('coaches') coaches(@CurrentUser() user: UserDocument) {
    return this.clubs.orgCoaches(user);
  }
  @Get('report') report(@CurrentUser() user: UserDocument, @Query() query: unknown) {
    return this.reports.orgReport(user, parse(MonthQuery, query).back);
  }

  @Get('summary')
  summary(@CurrentUser() user: UserDocument) {
    return this.clubs.orgSummary(user);
  }

  @Get('clubs')
  list(@CurrentUser() user: UserDocument, @Query() query: unknown) {
    return this.clubs.orgClubs(user, parse(OrgClubsQuery, query));
  }

  @Get('clubs/:id')
  one(@CurrentUser() user: UserDocument, @Param('id') id: string) {
    return this.clubs.orgClub(user, id);
  }
}

/** A coach's pending invitations from sport clubs; the club sees the coach's students only after acceptance. */
@Controller('coach/club-invites')
@Roles('coach')
export class CoachClubInvitesController {
  constructor(private readonly clubs: SportClubsService) {}

  @Get()
  list(@CurrentUser() user: UserDocument) {
    return this.clubs.invitesFor(user);
  }

  @Post(':clubId/accept')
  @HttpCode(200)
  accept(@CurrentUser() user: UserDocument, @Param('clubId') clubId: string) {
    return this.clubs.answerInvite(user, clubId, true);
  }

  @Post(':clubId/decline')
  @HttpCode(204)
  async decline(@CurrentUser() user: UserDocument, @Param('clubId') clubId: string) {
    await this.clubs.answerInvite(user, clubId, false);
  }
}

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: SportClub.name, schema: SportClubSchema },
      { name: Application.name, schema: ApplicationSchema },
      { name: CoachLink.name, schema: CoachLinkSchema },
      { name: ClubAnnouncement.name, schema: ClubAnnouncementSchema },
    ]),
    UsersModule,
    NotificationsModule,
  ],
  providers: [SportClubsService, ClubReportsService],
  controllers: [ClubManagerController, OrgController, CoachClubInvitesController],
  exports: [SportClubsService],
})
export class SportClubsModule {}
