import { Body, Controller, Header, HttpCode, Post, Req } from '@nestjs/common';
import { ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { AppError } from '../common/errors';
import { ipBucket } from '../common/ip';
import { hasCsrfHeader, isWebClient, type AuthedRequest, type AuthUser } from '../auth/auth.types';
import { AllowUnapproved } from '../auth/decorators/allow-unapproved.decorator';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { Public } from '../auth/decorators/public.decorator';
import { RegistrationScope, RequestOwner, type Owner } from '../auth/decorators/registration-scope.decorator';
import { Roles } from '../auth/decorators/roles.decorator';
import { RateLimiter } from '../redis/rate-limiter';
import {
  RegistrationStatusResponseDto, ResendRegistrationOtpResponseDto, StartRegistrationRequest, StartRegistrationResponseDto,
  VerifyRegistrationOtpRequest, VerifyRegistrationOtpResponseDto,
} from './dto/registration.dto';
import { RegistrationService, START_IP_LIMIT, START_IP_WINDOW_SECONDS } from './registration.service';

const tokenAuth = 'Registration-scope bearer token (from /registration/start) only; an access token is refused with 401.';

@ApiTags('registration')
@Controller('registration')
export class RegistrationController {
  constructor(
    private readonly registration: RegistrationService,
    private readonly limiter: RateLimiter,
  ) {}

  @Public()
  @Post('start')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ operationId: 'startRegistration', summary: 'Create an unverified account, send the registration OTP, return a registration token' })
  @ApiResponse({ status: 201, type: StartRegistrationResponseDto })
  @ApiResponse({ status: 400, description: 'VALIDATION_FAILED (details.fields names every invalid field; role fields as roleFields.<name>)' })
  @ApiResponse({ status: 403, description: 'CSRF_HEADER_REQUIRED (web client without x-requested-with: sakko-web)' })
  @ApiResponse({ status: 409, description: 'NATIONAL_ID_TAKEN (details.fields: nationalId) | MOBILE_TAKEN (details.fields: mobile)' })
  @ApiResponse({ status: 429, description: `RATE_LIMITED: ${START_IP_LIMIT} starts per hour per IP (Retry-After header)` })
  async start(@Body() body: StartRegistrationRequest, @Req() req: AuthedRequest): Promise<StartRegistrationResponseDto> {
    if (isWebClient(req) && !hasCsrfHeader(req)) throw new AppError('CSRF_HEADER_REQUIRED', 403);
    const ip = ipBucket(req.ip);
    const hit = await this.limiter.hit(`reg:start:ip:${ip}`, START_IP_LIMIT, START_IP_WINDOW_SECONDS);
    if (!hit.allowed) throw new AppError('RATE_LIMITED', 429, { retryAfterSeconds: hit.retryAfterSeconds });
    return this.registration.start(body, { ip });
  }

  @RegistrationScope()
  @Post('resend-otp')
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ operationId: 'resendRegistrationOtp', summary: 'Send a new registration code (60 s cooldown, 5 per day)' })
  @ApiResponse({ status: 200, type: ResendRegistrationOtpResponseDto })
  @ApiResponse({ status: 401, description: `UNAUTHORIZED | TOKEN_EXPIRED. ${tokenAuth}` })
  @ApiResponse({ status: 429, description: 'OTP_TOO_SOON | OTP_DAILY_LIMIT | OTP_IP_LIMIT (Retry-After header)' })
  resend(@RequestOwner() owner: Owner, @Req() req: AuthedRequest): Promise<ResendRegistrationOtpResponseDto> {
    return this.registration.resendOtp(owner.userId, { ip: ipBucket(req.ip) });
  }

  @RegistrationScope()
  @Post('verify-otp')
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ operationId: 'verifyRegistrationOtp', summary: 'Confirm the mobile with the SMS code' })
  @ApiResponse({ status: 200, type: VerifyRegistrationOtpResponseDto })
  @ApiResponse({ status: 400, description: 'VALIDATION_FAILED | AUTH_INVALID_OTP (wrong or expired code; deliberately not 401)' })
  @ApiResponse({ status: 401, description: `UNAUTHORIZED | TOKEN_EXPIRED. ${tokenAuth}` })
  @ApiResponse({ status: 429, description: 'OTP_LOCKED | OTP_IP_LIMIT (Retry-After header)' })
  verify(@RequestOwner() owner: Owner, @Body() body: VerifyRegistrationOtpRequest, @Req() req: AuthedRequest): Promise<VerifyRegistrationOtpResponseDto> {
    return this.registration.verifyOtp(owner.userId, body.code, { ip: ipBucket(req.ip) });
  }

  @RegistrationScope()
  @Post('submit')
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ operationId: 'submitRegistration', summary: 'Submit for review (students are approved immediately)' })
  @ApiResponse({ status: 200, type: RegistrationStatusResponseDto })
  @ApiResponse({ status: 401, description: `UNAUTHORIZED | TOKEN_EXPIRED (also after a successful submit). ${tokenAuth}` })
  @ApiResponse({ status: 409, description: 'MOBILE_NOT_VERIFIED | DOCUMENTS_MISSING (details.missing lists the document types) | INVALID_STATUS_TRANSITION' })
  submit(@RequestOwner() owner: Owner, @Req() req: AuthedRequest): Promise<RegistrationStatusResponseDto> {
    return this.registration.submit(owner.userId, { ip: ipBucket(req.ip) });
  }

  @Roles('student', 'trainer', 'club_manager', 'organization', 'referee')
  @AllowUnapproved('rejected')
  @Post('resubmit')
  @HttpCode(200)
  @ApiOperation({ operationId: 'resubmitRegistration', summary: 'Send a rejected registration back to review once the required documents are uploaded again' })
  @ApiResponse({ status: 200, type: RegistrationStatusResponseDto })
  @ApiResponse({ status: 401, description: 'UNAUTHORIZED | TOKEN_EXPIRED | SESSION_REVOKED (normal access token)' })
  @ApiResponse({ status: 403, description: 'ACCOUNT_NOT_APPROVED (account is not rejected) | FORBIDDEN_ROLE' })
  @ApiResponse({ status: 409, description: 'DOCUMENTS_MISSING (details.missing) | INVALID_STATUS_TRANSITION' })
  resubmit(@CurrentUser() user: AuthUser, @Req() req: AuthedRequest): Promise<RegistrationStatusResponseDto> {
    return this.registration.resubmit(user.id, { ip: ipBucket(req.ip) });
  }
}
