import { Body, Controller, Delete, Get, HttpCode, Param, Post } from '@nestjs/common';
import { LinkCodeInput, StudentAddCoachInput } from '@seko/shared';
import { Roles } from '../auth/roles.decorator.js';
import { CurrentUser } from '../auth/current-user.decorator.js';
import type { UserDocument } from '../users/user.schema.js';
import { parse } from '../common/zod.js';
import { FamilyService } from './family.service.js';
import { ProgressService } from './progress.service.js';

/** The signed-in student's own data. */
@Controller('student')
@Roles('student')
export class StudentController {
  constructor(
    private readonly family: FamilyService,
    private readonly progress: ProgressService,
  ) {}

  @Get('dashboard')
  dashboard(@CurrentUser() user: UserDocument) {
    return this.family.studentDashboard(user._id);
  }

  @Get('coach')
  coach(@CurrentUser() user: UserDocument) {
    return this.family.coach(user._id);
  }

  /** «مربیان من»: every active coach, oldest first. */
  @Get('coaches')
  coaches(@CurrentUser() user: UserDocument) {
    return this.family.coaches(user._id);
  }

  /** Add another coach by their 4-digit code (the student consents by acting: active at once). */
  @Post('coaches')
  addCoach(@CurrentUser() user: UserDocument, @Body() body: unknown) {
    return this.family.addCoach(user._id, parse(StudentAddCoachInput, body).coachCode);
  }

  @Get('coach-invites')
  coachInvites(@CurrentUser() user: UserDocument) {
    return this.family.coachInvites(user._id);
  }

  @Post('coach-invites/:coachId/accept')
  @HttpCode(200)
  acceptCoachInvite(@CurrentUser() user: UserDocument, @Param('coachId') coachId: string) {
    return this.family.answerCoachInvite(user._id, coachId, true);
  }

  @Post('coach-invites/:coachId/decline')
  @HttpCode(204)
  async declineCoachInvite(@CurrentUser() user: UserDocument, @Param('coachId') coachId: string) {
    await this.family.answerCoachInvite(user._id, coachId, false);
  }

  @Get('classes')
  classes(@CurrentUser() user: UserDocument) {
    return this.family.studentClasses(user._id);
  }

  @Get('attendance')
  attendance(@CurrentUser() user: UserDocument) {
    return this.family.attendance(user._id);
  }

  @Get('program')
  program(@CurrentUser() user: UserDocument) {
    return this.family.programsOf(user._id);
  }

  @Get('progress')
  progressList(@CurrentUser() user: UserDocument) {
    return this.progress.listFor(user._id);
  }

  @Get('progress/:skillKey')
  progressOne(@CurrentUser() user: UserDocument, @Param('skillKey') skillKey: string) {
    return this.progress.one(user._id, skillKey);
  }

  @Get('badges')
  badges(@CurrentUser() user: UserDocument) {
    return this.family.badges(user._id);
  }

  @Post('parent-link-code')
  linkCode(@CurrentUser() user: UserDocument) {
    return this.family.issueLinkCode(user._id);
  }
}

/** A parent's linked children. */
@Controller('parent/children')
@Roles('parent')
export class ParentController {
  constructor(private readonly family: FamilyService) {}

  @Get()
  list(@CurrentUser() user: UserDocument) {
    return this.family.children(user._id);
  }

  @Post()
  link(@CurrentUser() user: UserDocument, @Body() body: unknown) {
    return this.family.linkChild(user._id, parse(LinkCodeInput, body).code);
  }

  @Delete(':studentId')
  @HttpCode(204)
  async unlink(@CurrentUser() user: UserDocument, @Param('studentId') studentId: string) {
    await this.family.unlink(user._id, studentId);
  }

  @Get(':studentId/dashboard')
  dashboard(@CurrentUser() user: UserDocument, @Param('studentId') studentId: string) {
    return this.family.childDashboard(user._id, studentId);
  }

  @Get(':studentId/attendance')
  attendance(@CurrentUser() user: UserDocument, @Param('studentId') studentId: string) {
    return this.family.childAttendance(user._id, studentId);
  }

  @Get(':studentId/progress')
  progress(@CurrentUser() user: UserDocument, @Param('studentId') studentId: string) {
    return this.family.childProgress(user._id, studentId);
  }

  @Get(':studentId/badges')
  badges(@CurrentUser() user: UserDocument, @Param('studentId') studentId: string) {
    return this.family.childBadges(user._id, studentId);
  }

  @Get(':studentId/program')
  program(@CurrentUser() user: UserDocument, @Param('studentId') studentId: string) {
    return this.family.childPrograms(user._id, studentId);
  }
}
