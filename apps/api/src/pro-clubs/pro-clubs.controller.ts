import { Body, Controller, Delete, Get, HttpCode, Inject, Param, Patch, Post, Put, Query, Req, Res } from '@nestjs/common';
import type { Request, Response } from 'express';
import { Redis } from 'ioredis';
import { REDIS } from '../common/redis.module.js';
import { rateLimitWait, tooManyRequests } from '../common/rate-limit.js';
import { z } from 'zod';
import {
  CertificateIssueInput,
  CertificateRevokeInput,
  CertificateTemplateInput,
  CertificateTemplatePatch,
  ClubAppealDecisionInput,
  ClubAppealInput,
  ClubEvaluationApprovalInput,
  ClubEvaluationInput,
  ClubJudgesAssignInput,
  JudgeInput,
  JudgeSettingsPatch,
  JudgePatch,
  ClubJoinInput,
  ClubPaymentVerifyInput,
  ClubReviewInput,
  ClubStatus,
  ClubVideoInput,
  ProClubInput,
  ProClubPatch,
} from '@seko/shared';
import { ProClubsService } from './pro-clubs.service.js';
import { MembershipsService } from './memberships.service.js';
import { CertificatesService } from './certificates.service.js';
import { CertificateTemplatesService } from './certificate-templates.service.js';
import { JudgingService } from './judging.service.js';
import { toProClubDto } from './pro-club.schema.js';
import { Public } from '../auth/public.decorator.js';
import { Roles } from '../auth/roles.decorator.js';
import { CurrentUser } from '../auth/current-user.decorator.js';
import type { UserDocument } from '../users/user.schema.js';
import { parse } from '../common/zod.js';

/** Public catalog + the signed-in user's own membership (any account may join; no approved role needed). */
@Controller('professional-clubs')
export class ProClubsController {
  constructor(
    private readonly clubs: ProClubsService,
    private readonly memberships: MembershipsService,
    private readonly judging: JudgingService,
  ) {}

  @Public()
  @Get()
  async list() {
    return (await this.clubs.listPublished()).map(toProClubDto);
  }

  @Public()
  @Get(':slug')
  async one(@Param('slug') slug: string) {
    return toProClubDto(await this.clubs.findPublished(slug));
  }

  @Get(':slug/membership')
  async mine(@CurrentUser() user: UserDocument, @Param('slug') slug: string) {
    const club = await this.clubs.findPublished(slug);
    const m = await this.memberships.findMine(user, club);
    return m ? this.memberships.dto(m, club) : { status: 'not_registered' };
  }

  @Post(':slug/membership')
  async join(@CurrentUser() user: UserDocument, @Param('slug') slug: string, @Body() body: unknown) {
    const club = await this.clubs.findPublished(slug);
    return this.memberships.dto(await this.memberships.join(user, club, parse(ClubJoinInput, body)), club);
  }

  @Post(':slug/membership/payment')
  async pay(@CurrentUser() user: UserDocument, @Param('slug') slug: string) {
    const club = await this.clubs.findPublished(slug);
    const { membership, ...payment } = await this.memberships.startPayment(user, club);
    return { ...this.memberships.dto(membership, club), ...payment };
  }

  @Post(':slug/membership/payment/verify')
  @HttpCode(200)
  async verifyPayment(@CurrentUser() user: UserDocument, @Param('slug') slug: string, @Body() body: unknown) {
    const club = await this.clubs.findPublished(slug);
    const { trackId } = parse(ClubPaymentVerifyInput, body);
    return this.memberships.dto(await this.memberships.verifyPayment(user, club, trackId), club);
  }

  @Post(':slug/membership/video')
  @HttpCode(200)
  async video(@CurrentUser() user: UserDocument, @Param('slug') slug: string, @Body() body: unknown) {
    const club = await this.clubs.findPublished(slug);
    const { fileId } = parse(ClubVideoInput, body);
    return this.memberships.dto(await this.memberships.submitVideo(user, club, fileId), club);
  }

  /** «ثبت اعتراض»: only after a rejection, once per attempt. */
  @Post(':slug/membership/appeal')
  @HttpCode(200)
  async appeal(@CurrentUser() user: UserDocument, @Param('slug') slug: string, @Body() body: unknown) {
    const club = await this.clubs.findPublished(slug);
    const { reason } = parse(ClubAppealInput, body);
    return this.memberships.dto(await this.judging.fileAppeal(user, club, reason), club);
  }
}

const MembershipQuery = z.object({
  status: z.enum(Object.values(ClubStatus) as [ClubStatus, ...ClubStatus[]]).optional(),
  appeal: z.enum(['pending', 'upheld', 'denied']).optional(),
  clubId: z.string().optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

@Controller('admin')
@Roles('super_admin')
export class AdminProClubsController {
  constructor(
    private readonly clubs: ProClubsService,
    private readonly memberships: MembershipsService,
    private readonly certificates: CertificatesService,
    private readonly judging: JudgingService,
  ) {}

  @Get('club-judges')
  judges() {
    return this.judging.listJudges();
  }

  @Get('club-judge-settings')
  judgeSettings() {
    return this.judging.settings();
  }

  @Patch('club-judge-settings')
  updateJudgeSettings(@Body() body: unknown) {
    return this.judging.updateSettings(parse(JudgeSettingsPatch, body).defaultFee);
  }

  @Post('club-judges')
  createJudge(@CurrentUser() admin: UserDocument, @Body() body: unknown) {
    return this.judging.createJudge(admin, parse(JudgeInput, body));
  }

  @Patch('club-judges/:id')
  updateJudge(@Param('id') id: string, @Body() body: unknown) {
    return this.judging.updateJudge(id, parse(JudgePatch, body));
  }

  @Put('club-memberships/:id/judges')
  assignJudges(@Param('id') id: string, @CurrentUser() admin: UserDocument, @Body() body: unknown) {
    return this.judging.assign(id, admin, parse(ClubJudgesAssignInput, body).judgeIds);
  }

  @Post('club-memberships/:id/judges/:judgeId/evaluation')
  @HttpCode(200)
  evaluate(@Param('id') id: string, @Param('judgeId') judgeId: string, @CurrentUser() admin: UserDocument, @Body() body: unknown) {
    return this.judging.evaluate(id, judgeId, admin, parse(ClubEvaluationInput, body));
  }

  @Post('club-memberships/:id/judges/:judgeId/approval')
  @HttpCode(200)
  approveEvaluation(@Param('id') id: string, @Param('judgeId') judgeId: string, @CurrentUser() admin: UserDocument, @Body() body: unknown) {
    return this.judging.approve(id, judgeId, admin, parse(ClubEvaluationApprovalInput, body));
  }

  @Post('club-memberships/:id/appeal/decision')
  @HttpCode(200)
  decideAppeal(@Param('id') id: string, @CurrentUser() admin: UserDocument, @Body() body: unknown) {
    return this.judging.decideAppeal(id, admin, parse(ClubAppealDecisionInput, body));
  }

  /** Admin DTO adds `prefixLocked`: the club issued certificates, so its certificate prefix is fixed. */
  @Get('professional-clubs')
  async list() {
    const [clubs, locked] = await Promise.all([this.clubs.listAll(), this.clubs.prefixLockedIds()]);
    return clubs.map((c) => ({ ...toProClubDto(c), prefixLocked: locked.has(c.id as string) }));
  }

  @Post('professional-clubs')
  async create(@Body() body: unknown) {
    return { ...toProClubDto(await this.clubs.create(parse(ProClubInput, body))), prefixLocked: false };
  }

  @Patch('professional-clubs/:id')
  async update(@Param('id') id: string, @Body() body: unknown) {
    const club = await this.clubs.update(id, parse(ProClubPatch, body));
    return { ...toProClubDto(club), prefixLocked: (await this.clubs.prefixLockedIds()).has(club.id as string) };
  }

  @Get('club-memberships')
  listMemberships(@Query() query: unknown) {
    return this.memberships.list(parse(MembershipQuery, query));
  }

  @Get('club-memberships/:id')
  membership(@Param('id') id: string) {
    return this.memberships.detail(id);
  }

  @Post('club-memberships/:id/review')
  @HttpCode(200)
  review(@Param('id') id: string, @CurrentUser() admin: UserDocument, @Body() body: unknown) {
    return this.memberships.review(id, admin, parse(ClubReviewInput, body));
  }

  @Post('club-memberships/:id/certificate')
  issue(@Param('id') id: string, @CurrentUser() admin: UserDocument, @Body() body: unknown) {
    return this.certificates.issue(id, admin, parse(CertificateIssueInput, body ?? {}));
  }

  @Post('certificates/:code/revoke')
  @HttpCode(200)
  revoke(@Param('code') code: string, @Body() body: unknown) {
    return this.certificates.revoke(code, parse(CertificateRevokeInput, body).reason);
  }
}

const TemplateQuery = z.object({ clubId: z.string().optional(), disciplineId: z.string().optional() });

/** Default certificate templates per (club × discipline) — super admin only. */
@Controller('admin/certificate-templates')
@Roles('super_admin')
export class AdminCertificateTemplatesController {
  constructor(private readonly templates: CertificateTemplatesService) {}

  @Get()
  list(@Query() query: unknown) {
    return this.templates.list(parse(TemplateQuery, query));
  }

  @Post()
  create(@Body() body: unknown, @CurrentUser() admin: UserDocument) {
    return this.templates.create(parse(CertificateTemplateInput, body), admin);
  }

  @Patch(':id')
  update(@Param('id') id: string, @Body() body: unknown, @CurrentUser() admin: UserDocument) {
    return this.templates.update(id, parse(CertificateTemplatePatch, body), admin);
  }

  @Delete(':id')
  remove(@Param('id') id: string, @CurrentUser() admin: UserDocument) {
    return this.templates.remove(id, admin);
  }
}

/** Public verification lookups allowed per client IP per minute (certificate codes are sequential). */
export const VERIFY_LIMIT_PER_MIN = 30;

@Controller()
export class CertificatesController {
  constructor(
    private readonly certificates: CertificatesService,
    @Inject(REDIS) private readonly redis: Redis,
  ) {}

  @Get('me/certificates')
  mine(@CurrentUser() user: UserDocument) {
    return this.certificates.mine(user);
  }

  @Get('certificates/:code')
  one(@CurrentUser() user: UserDocument, @Param('code') code: string) {
    return this.certificates.forViewer(code, user);
  }

  /** Public verification by certificate number or QR scan (no sign-in). Exposes no private data. */
  @Public()
  @Get('verify/:code')
  async verify(@Param('code') code: string, @Req() req: Request, @Res({ passthrough: true }) res: Response) {
    // req.ip is the socket address (trust proxy is off), so X-Forwarded-For cannot dodge the limit.
    const wait = await rateLimitWait(this.redis, `ratelimit:verify:${req.ip}`, VERIFY_LIMIT_PER_MIN, 60);
    if (wait) {
      res.setHeader('Retry-After', String(wait));
      throw tooManyRequests();
    }
    return this.certificates.verify(code);
  }
}

