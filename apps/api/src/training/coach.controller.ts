import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post, Query } from '@nestjs/common';
import { z } from 'zod';
import { ClassInput, ClassPatch, CoachAddStudentInput, EnrollInput, StudentPatch } from '@seko/shared';
import { Roles } from '../auth/roles.decorator.js';
import { CurrentUser } from '../auth/current-user.decorator.js';
import type { UserDocument } from '../users/user.schema.js';
import { parse } from '../common/zod.js';
import { ClassesService } from './classes.service.js';
import { CoachStudentsService } from './coach-students.service.js';
import { CoachLinksService } from './coach-links.service.js';

const AllQuery = z.object({ all: z.enum(['true', 'false']).optional() });

@Controller('coach')
@Roles('coach')
export class CoachClassesController {
  constructor(
    private readonly classes: ClassesService,
    private readonly coachStudents: CoachStudentsService,
    private readonly coachLinks: CoachLinksService,
  ) {}

  @Get('classes')
  list(@CurrentUser() user: UserDocument, @Query() query: unknown) {
    return this.classes.list(user._id, parse(AllQuery, query).all === 'true');
  }

  @Post('classes')
  create(@CurrentUser() user: UserDocument, @Body() body: unknown) {
    return this.classes.create(user._id, parse(ClassInput, body));
  }

  @Get('classes/:id')
  get(@CurrentUser() user: UserDocument, @Param('id') id: string) {
    return this.classes.get(user._id, id);
  }

  @Patch('classes/:id')
  update(@CurrentUser() user: UserDocument, @Param('id') id: string, @Body() body: unknown) {
    return this.classes.update(user._id, id, parse(ClassPatch, body));
  }

  @Delete('classes/:id')
  @HttpCode(204)
  async archive(@CurrentUser() user: UserDocument, @Param('id') id: string) {
    await this.classes.archive(user._id, id);
  }

  @Post('classes/:id/students')
  @HttpCode(200)
  enroll(@CurrentUser() user: UserDocument, @Param('id') id: string, @Body() body: unknown) {
    return this.classes.enroll(user._id, id, parse(EnrollInput, body).studentIds);
  }

  @Delete('classes/:id/students/:studentId')
  unenroll(@CurrentUser() user: UserDocument, @Param('id') id: string, @Param('studentId') studentId: string) {
    return this.classes.unenroll(user._id, id, studentId);
  }

  @Get('students')
  students(@CurrentUser() user: UserDocument) {
    return this.classes.students(user._id);
  }

  /** The coach registers one of their own students (approved at once, linked to this coach). */
  @Post('students')
  addStudent(@CurrentUser() user: UserDocument, @Body() body: unknown) {
    return this.coachStudents.add(user, parse(CoachAddStudentInput, body));
  }

  @Get('students/:id')
  student(@CurrentUser() user: UserDocument, @Param('id') id: string) {
    return this.classes.student(user._id, id);
  }

  /** «حذف از شاگردان»: ends the link and unenrolls the student from this coach's classes only. */
  @Delete('students/:id')
  @HttpCode(204)
  async removeStudent(@CurrentUser() user: UserDocument, @Param('id') id: string) {
    await this.coachLinks.remove(user._id, id);
  }

  @Patch('students/:id')
  updateStudent(@CurrentUser() user: UserDocument, @Param('id') id: string, @Body() body: unknown) {
    return this.classes.updateStudent(user._id, id, parse(StudentPatch, body));
  }
}
