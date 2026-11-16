import { Body, Controller, Get, HttpCode, Param, Patch, Post, Query } from '@nestjs/common';
import { z } from 'zod';
import { AssignInput, ProgramCreateInput, ProgramPatch } from '@seko/shared';
import { Roles } from '../auth/roles.decorator.js';
import { CurrentUser } from '../auth/current-user.decorator.js';
import type { UserDocument } from '../users/user.schema.js';
import { parse } from '../common/zod.js';
import { ProgramsService } from './programs.service.js';

const TemplateQuery = z.object({ disciplineId: z.string().max(40).optional() });

@Controller('training/templates')
@Roles('coach')
export class TemplatesController {
  constructor(private readonly programs: ProgramsService) {}

  @Get()
  list(@Query() query: unknown) {
    return this.programs.templates(parse(TemplateQuery, query).disciplineId);
  }

  @Get(':id')
  get(@Param('id') id: string) {
    return this.programs.template(id);
  }
}

@Controller('coach/programs')
@Roles('coach')
export class CoachProgramsController {
  constructor(private readonly programs: ProgramsService) {}

  @Get()
  list(@CurrentUser() user: UserDocument) {
    return this.programs.list(user._id);
  }

  @Post()
  create(@CurrentUser() user: UserDocument, @Body() body: unknown) {
    return this.programs.create(user._id, parse(ProgramCreateInput, body));
  }

  @Get(':id')
  get(@CurrentUser() user: UserDocument, @Param('id') id: string) {
    return this.programs.get(user._id, id);
  }

  @Patch(':id')
  update(@CurrentUser() user: UserDocument, @Param('id') id: string, @Body() body: unknown) {
    return this.programs.update(user._id, id, parse(ProgramPatch, body));
  }

  @Post(':id/assign')
  @HttpCode(200)
  assign(@CurrentUser() user: UserDocument, @Param('id') id: string, @Body() body: unknown) {
    return this.programs.assign(user._id, id, parse(AssignInput, body));
  }
}
