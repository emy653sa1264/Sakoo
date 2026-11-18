import { Body, Controller, Delete, Get, HttpCode, Inject, Param, Patch, Post, Query, Req } from '@nestjs/common';
import type { Request } from 'express';
import type { Redis } from 'ioredis';
import { z } from 'zod';
import {
  AthleteCorrectionInput,
  CompetitionCancelInput,
  CompetitionInput,
  CompetitionListQuery,
  CompetitionPatch,
  CompetitionRejectInput,
  CompetitionStatus,
  MatchCorrectionInput,
  MatchResultInput,
  MatchScheduleInput,
  MergeCategoryInput,
  RefereeAssignInput,
  RegisterInput,
  RegistrationPayInput,
  WeighInInput,
} from '@seko/shared';
import { Roles } from '../auth/roles.decorator.js';
import { Public } from '../auth/public.decorator.js';
import { CurrentUser } from '../auth/current-user.decorator.js';
import type { UserDocument } from '../users/user.schema.js';
import { parse } from '../common/zod.js';
import { REDIS } from '../common/redis.module.js';
import { rateLimitWait, tooManyRequests } from '../common/rate-limit.js';
import { CompetitionsService } from './competitions.service.js';
import { RegistrationsService } from './registrations.service.js';
import { BracketsService } from './brackets.service.js';
import { CardsService } from './cards.service.js';
import { CompetitionEarningsService } from './competition-earnings.service.js';

const statuses = Object.values(CompetitionStatus) as [CompetitionStatus, ...CompetitionStatus[]];
const Paging = { page: z.coerce.number().int().min(1).default(1), pageSize: z.coerce.number().int().min(1).max(100).default(20) };
const ManageQuery = z.object({ status: z.enum(statuses).optional(), ...Paging });
const AdminQuery = z.object({ status: z.enum(statuses).optional(), q: z.string().trim().max(80).optional(), ...Paging });
const RegistrationsQuery = z.object({ status: z.enum(['pending_payment', 'registered', 'cancelled', 'expired']).optional(), ...Paging });

/** Competition moderation queue (super admin). */
@Controller('admin/competitions')
@Roles('super_admin')
export class AdminCompetitionsController {
  constructor(private readonly comps: CompetitionsService) {}

  @Get()
  list(@Query() query: unknown) {
    return this.comps.adminList(parse(AdminQuery, query));
  }

  @Get(':id')
  one(@Param('id') id: string) {
    return this.comps.adminGet(id);
  }

  @Post(':id/approve')
  @HttpCode(200)
  approve(@CurrentUser() admin: UserDocument, @Param('id') id: string) {
    return this.comps.approve(id, admin);
  }

  @Post(':id/reject')
  @HttpCode(200)
  reject(@CurrentUser() admin: UserDocument, @Param('id') id: string, @Body() body: unknown) {
    return this.comps.reject(id, parse(CompetitionRejectInput, body).reason, admin);
  }
}

/** Organizers (club managers and coaches) run their own competitions; the super admin may act on any. */
@Controller('competitions/manage')
@Roles('club_manager', 'coach', 'super_admin')
export class ManageCompetitionsController {
  constructor(
    private readonly comps: CompetitionsService,
    private readonly regs: RegistrationsService,
    private readonly brackets: BracketsService,
    private readonly earnings: CompetitionEarningsService,
  ) {}

  @Post()
  create(@CurrentUser() user: UserDocument, @Body() body: unknown) {
    return this.comps.create(user, parse(CompetitionInput, body));
  }

  @Get()
  list(@CurrentUser() user: UserDocument, @Query() query: unknown) {
    return this.comps.listMine(user, parse(ManageQuery, query));
  }

  @Get(':id')
  one(@CurrentUser() user: UserDocument, @Param('id') id: string) {
    return this.comps.getMine(user, id);
  }

  @Patch(':id')
  update(@CurrentUser() user: UserDocument, @Param('id') id: string, @Body() body: unknown) {
    return this.comps.update(user, id, parse(CompetitionPatch, body));
  }

  @Post(':id/submit')
  @HttpCode(200)
  submit(@CurrentUser() user: UserDocument, @Param('id') id: string) {
    return this.comps.submit(user, id);
  }

  @Post(':id/close-registration')
  @HttpCode(200)
  close(@CurrentUser() user: UserDocument, @Param('id') id: string) {
    return this.comps.closeRegistration(user, id);
  }

  @Post(':id/start')
  @HttpCode(200)
  start(@CurrentUser() user: UserDocument, @Param('id') id: string) {
    return this.comps.start(user, id);
  }

  @Post(':id/finish')
  @HttpCode(200)
  finish(@CurrentUser() user: UserDocument, @Param('id') id: string) {
    return this.comps.finish(user, id);
  }

  @Post(':id/publish-results')
  @HttpCode(200)
  publish(@CurrentUser() user: UserDocument, @Param('id') id: string) {
    return this.comps.publishResults(user, id);
  }

  @Post(':id/cancel')
  @HttpCode(200)
  cancel(@CurrentUser() user: UserDocument, @Param('id') id: string, @Body() body: unknown) {
    return this.regs.cancelCompetition(user, id, parse(CompetitionCancelInput, body).reason);
  }

  @Get(':id/registrations')
  registrations(@CurrentUser() user: UserDocument, @Param('id') id: string, @Query() query: unknown) {
    return this.regs.listFor(user, id, parse(RegistrationsQuery, query));
  }

  @Post(':id/registrations/:rid/weigh-in')
  @HttpCode(200)
  weighIn(@CurrentUser() user: UserDocument, @Param('id') id: string, @Param('rid') rid: string, @Body() body: unknown) {
    return this.regs.weighIn(user, id, rid, parse(WeighInInput, body).actualWeight);
  }

  @Patch(':id/registrations/:rid')
  correct(@CurrentUser() user: UserDocument, @Param('id') id: string, @Param('rid') rid: string, @Body() body: unknown) {
    return this.regs.correctAthlete(user, id, rid, parse(AthleteCorrectionInput, body));
  }

  @Post(':id/registrations/:rid/cancel')
  @HttpCode(200)
  cancelRegistration(@CurrentUser() user: UserDocument, @Param('id') id: string, @Param('rid') rid: string) {
    return this.regs.cancelByOrganizer(user, id, rid);
  }

  @Post(':id/categorize')
  @HttpCode(200)
  categorize(@CurrentUser() user: UserDocument, @Param('id') id: string) {
    return this.regs.categorizeAll(user, id);
  }

  @Get(':id/categories')
  categories(@CurrentUser() user: UserDocument, @Param('id') id: string) {
    return this.regs.listCategories(user, id);
  }

  @Post(':id/categories/:cid/merge')
  @HttpCode(200)
  merge(@CurrentUser() user: UserDocument, @Param('id') id: string, @Param('cid') cid: string, @Body() body: unknown) {
    return this.regs.mergeCategory(user, id, cid, parse(MergeCategoryInput, body).intoCategoryId);
  }

  @Get(':id/preview')
  preview(@CurrentUser() user: UserDocument, @Param('id') id: string) {
    return this.brackets.preview(user, id);
  }

  @Post(':id/brackets/generate')
  @HttpCode(200)
  generate(@CurrentUser() user: UserDocument, @Param('id') id: string) {
    return this.brackets.generate(user, id);
  }

  @Get(':id/brackets')
  bracketList(@CurrentUser() user: UserDocument, @Param('id') id: string) {
    return this.brackets.list(user, id);
  }

  @Get(':id/brackets/history')
  history(@CurrentUser() user: UserDocument, @Param('id') id: string) {
    return this.brackets.history(user, id);
  }

  @Get(':id/standings')
  standings(@CurrentUser() user: UserDocument, @Param('id') id: string) {
    return this.brackets.standings(user, id);
  }

  @Patch(':id/matches/:mid')
  schedule(@CurrentUser() user: UserDocument, @Param('id') id: string, @Param('mid') mid: string, @Body() body: unknown) {
    return this.brackets.schedule(user, id, mid, parse(MatchScheduleInput, body));
  }

  @Get(':id/referees')
  referees(@CurrentUser() user: UserDocument, @Param('id') id: string) {
    return this.comps.referees(user, id);
  }

  @Post(':id/referees')
  addReferee(@CurrentUser() user: UserDocument, @Param('id') id: string, @Body() body: unknown) {
    return this.comps.addReferee(user, id, parse(RefereeAssignInput, body).mobile);
  }

  @Delete(':id/referees/:userId')
  removeReferee(@CurrentUser() user: UserDocument, @Param('id') id: string, @Param('userId') userId: string) {
    return this.comps.removeReferee(user, id, userId);
  }

  @Get(':id/finance')
  async finance(@CurrentUser() user: UserDocument, @Param('id') id: string) {
    return this.earnings.finance((await this.comps.owned(user, id))._id);
  }

  @Get(':id/audit')
  audit(@CurrentUser() user: UserDocument, @Param('id') id: string) {
    return this.comps.auditTrail(user, id);
  }
}

/** Athletes (students) and parents on behalf of a linked child. */
@Controller('competitions')
@Roles('student', 'parent')
export class AthleteCompetitionsController {
  constructor(
    private readonly regs: RegistrationsService,
    private readonly cards: CardsService,
    private readonly brackets: BracketsService,
  ) {}

  @Get('registrations/mine')
  mine(@CurrentUser() user: UserDocument) {
    return this.regs.listMine(user);
  }

  @Post('registrations/:rid/pay')
  @HttpCode(200)
  pay(@CurrentUser() user: UserDocument, @Param('rid') rid: string, @Body() body: unknown) {
    return this.regs.pay(user, rid, parse(RegistrationPayInput, body).payWith);
  }

  @Post('registrations/:rid/cancel')
  @HttpCode(200)
  cancel(@CurrentUser() user: UserDocument, @Param('rid') rid: string) {
    return this.regs.cancelMine(user, rid);
  }

  @Get('cards/mine')
  cardsMine(@CurrentUser() user: UserDocument) {
    return this.cards.mine(user._id);
  }

  @Get('my-schedule')
  schedule(@CurrentUser() user: UserDocument) {
    return this.brackets.mySchedule(user);
  }

  @Post(':id/register')
  register(@CurrentUser() user: UserDocument, @Param('id') id: string, @Body() body: unknown) {
    return this.regs.register(user, id, parse(RegisterInput, body));
  }
}

/** Referees are assigned per competition (any signed-in user); the service hides everything else with a 404. */
@Controller('competitions')
export class RefereeCompetitionsController {
  constructor(private readonly brackets: BracketsService) {}

  @Get('refereeing')
  refereeing(@CurrentUser() user: UserDocument) {
    return this.brackets.refereeing(user);
  }

  @Post('matches/:mid/result')
  @HttpCode(200)
  result(@CurrentUser() user: UserDocument, @Param('mid') mid: string, @Body() body: unknown) {
    return this.brackets.submitResult(user, mid, parse(MatchResultInput, body));
  }

  @Post('matches/:mid/confirm')
  @HttpCode(200)
  confirm(@CurrentUser() user: UserDocument, @Param('mid') mid: string) {
    return this.brackets.confirmResult(user, mid);
  }

  @Post('matches/:mid/correct')
  @HttpCode(200)
  correct(@CurrentUser() user: UserDocument, @Param('mid') mid: string, @Body() body: unknown) {
    return this.brackets.correct(user, mid, parse(MatchCorrectionInput, body));
  }
}

/** Token-free: only public statuses are visible. */
@Public()
@Controller('competitions')
export class PublicCompetitionsController {
  constructor(
    private readonly comps: CompetitionsService,
    private readonly brackets: BracketsService,
  ) {}

  @Get()
  list(@Query() query: unknown) {
    return this.comps.publicList(parse(CompetitionListQuery, query));
  }

  @Get(':id')
  one(@Param('id') id: string) {
    return this.comps.publicGet(id);
  }

  @Get(':id/brackets')
  publicBrackets(@Param('id') id: string) {
    return this.brackets.publicList(id);
  }

  @Get(':id/standings')
  publicStandings(@Param('id') id: string) {
    return this.brackets.publicStandings(id);
  }
}

/** Checks per IP per minute on the public card verification: stops code guessing. */
export const CARD_VERIFY_LIMIT_PER_MIN = 30;

@Public()
@Controller('public/competition-cards')
export class PublicCardsController {
  constructor(
    private readonly cards: CardsService,
    @Inject(REDIS) private readonly redis: Redis,
  ) {}

  @Get(':code')
  async verify(@Req() req: Request, @Param('code') code: string) {
    if (await rateLimitWait(this.redis, `ratelimit:card-verify:${req.ip ?? 'unknown'}`, CARD_VERIFY_LIMIT_PER_MIN, 60)) throw tooManyRequests();
    return this.cards.verify(code.toUpperCase());
  }
}
