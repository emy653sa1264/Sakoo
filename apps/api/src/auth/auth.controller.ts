import { Body, Controller, Get, HttpCode, Post, Req, Res } from '@nestjs/common';
import { ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import { ipBucket } from '../common/ip';
import { RateLimiter } from '../redis/rate-limiter';
import { AuditService } from '../audit/audit.service';
import { AppError } from '../common/errors';
import { UsersService } from '../users/users.service';
import { AuthResponseDto, LoginRequest, OtpRequestRequest, OtpRequestResponseDto, OtpVerifyRequest, RefreshRequest, SessionUserDto } from './auth.dto';
import { AuthService } from './auth.service';
import { AuthTransport, type AuthResponse } from './auth-transport';
import { REFRESH_COOKIE, hasCsrfHeader, isWebClient, type AuthedRequest, type AuthUser } from './auth.types';
import { AllowUnapproved } from './decorators/allow-unapproved.decorator';
import { CurrentUser } from './decorators/current-user.decorator';
import { Public } from './decorators/public.decorator';
import { SessionStore } from './session.store';
import { TokenService } from './token.service';

/** Refresh calls per normalised client IP per minute. */
export const REFRESH_IP_LIMIT = 30;
export const REFRESH_WINDOW_SECONDS = 60;

/** Web (cookie) clients must prove same-origin intent on the unauthenticated unsafe routes too (login CSRF, SMS abuse). */
function assertWebCsrf(req: AuthedRequest): void {
  if (isWebClient(req) && !hasCsrfHeader(req)) throw new AppError('CSRF_HEADER_REQUIRED', 403);
}

@ApiTags('auth')
@Controller('auth')
export class AuthController {
  constructor(
    private readonly tokens: TokenService,
    private readonly sessions: SessionStore,
    private readonly transport: AuthTransport,
    private readonly users: UsersService,
    private readonly audit: AuditService,
    private readonly auth: AuthService,
    private readonly limiter: RateLimiter,
  ) {}

  @Public()
  @Post('login')
  @HttpCode(200)
  @ApiOperation({ operationId: 'login', summary: 'Sign in with national ID and password' })
  @ApiResponse({ status: 200, type: AuthResponseDto })
  @ApiResponse({ status: 401, description: 'AUTH_INVALID_CREDENTIALS (unknown ID, wrong password and malformed input are indistinguishable)' })
  @ApiResponse({ status: 403, description: 'ACCOUNT_SUSPENDED | ACCOUNT_BLOCKED | ACCOUNT_UNVERIFIED (only after a correct password)' })
  @ApiResponse({ status: 429, description: 'LOGIN_LOCKED (Retry-After header); refused even with the correct password' })
  @ApiResponse({ status: 403, description: 'CSRF_HEADER_REQUIRED (web client without x-requested-with: sakko-web)' })
  login(@Body() body: LoginRequest, @Req() req: AuthedRequest, @Res({ passthrough: true }) res: Response): Promise<AuthResponse> {
    assertWebCsrf(req);
    return this.auth.login(req, res, body);
  }

  @Public()
  @Post('otp/request')
  @HttpCode(202)
  @ApiOperation({ operationId: 'requestLoginOtp', summary: 'Ask for a login code by SMS' })
  @ApiResponse({ status: 202, type: OtpRequestResponseDto, description: 'Same answer for every well-formed mobile, registered or not' })
  @ApiResponse({ status: 429, description: 'OTP_TOO_SOON | OTP_DAILY_LIMIT | OTP_IP_LIMIT (Retry-After header)' })
  @ApiResponse({ status: 403, description: 'CSRF_HEADER_REQUIRED (web client without x-requested-with: sakko-web)' })
  otpRequest(@Body() body: OtpRequestRequest, @Req() req: AuthedRequest): Promise<OtpRequestResponseDto> {
    assertWebCsrf(req);
    return this.auth.otpRequest(req, body.mobile);
  }

  @Public()
  @Post('otp/verify')
  @HttpCode(200)
  @ApiOperation({ operationId: 'verifyLoginOtp', summary: 'Sign in with the SMS code' })
  @ApiResponse({ status: 200, type: AuthResponseDto })
  @ApiResponse({ status: 401, description: 'AUTH_INVALID_OTP (wrong, expired, used, unknown mobile: indistinguishable)' })
  @ApiResponse({ status: 403, description: 'ACCOUNT_SUSPENDED | ACCOUNT_BLOCKED | ACCOUNT_UNVERIFIED' })
  @ApiResponse({ status: 429, description: 'OTP_LOCKED | OTP_IP_LIMIT (Retry-After header)' })
  @ApiResponse({ status: 403, description: 'CSRF_HEADER_REQUIRED (web client without x-requested-with: sakko-web)' })
  otpVerify(@Body() body: OtpVerifyRequest, @Req() req: AuthedRequest, @Res({ passthrough: true }) res: Response): Promise<AuthResponse> {
    assertWebCsrf(req);
    return this.auth.otpVerify(req, res, body);
  }

  @Public()
  @Post('refresh')
  @HttpCode(200)
  @ApiOperation({ operationId: 'refreshSession', summary: 'Rotate the refresh token and issue a new access/refresh pair' })
  @ApiResponse({ status: 200, type: AuthResponseDto })
  @ApiResponse({ status: 401, description: 'UNAUTHORIZED | TOKEN_EXPIRED | SESSION_REVOKED | REFRESH_REUSED' })
  @ApiResponse({ status: 403, description: 'CSRF_HEADER_REQUIRED (cookie transport without x-requested-with: sakko-web)' })
  @ApiResponse({ status: 429, description: 'RATE_LIMITED: 30 refreshes per minute per IP (Retry-After header)' })
  async refresh(
    @Body() body: RefreshRequest,
    @Req() req: AuthedRequest,
    @Res({ passthrough: true }) res: Response,
  ): Promise<AuthResponse> {
    // Per-IP budget BEFORE any token work, so garbage tokens cannot be used to burn CPU/Redis unmetered. Fails closed (503).
    const hit = await this.limiter.hit(`refresh:ip:${ipBucket(req.ip)}`, REFRESH_IP_LIMIT, REFRESH_WINDOW_SECONDS);
    if (!hit.allowed) throw new AppError('RATE_LIMITED', 429, { retryAfterSeconds: hit.retryAfterSeconds });
    const web = isWebClient(req);
    // The refresh cookie authenticates this unsafe request, so it needs the same CSRF header as any cookie-authenticated POST.
    if (web && !hasCsrfHeader(req)) throw new AppError('CSRF_HEADER_REQUIRED', 403);
    const presented: unknown = web ? (req.cookies as Record<string, unknown> | undefined)?.[REFRESH_COOKIE] : body?.refreshToken;
    const claims = this.tokens.verifyRefresh(presented);

    // Check the account BEFORE rotating, so a Mongo failure cannot strand a committed rotation.
    const user = await this.users.findById(claims.sub);
    if (!user || user.status === 'suspended' || user.status === 'blocked') {
      await this.sessions.revoke(claims.sid);
      this.transport.clearSession(res);
      throw new AppError('SESSION_REVOKED', 401);
    }

    const rotated = await this.sessions.rotate(claims.sid, claims.jti);
    if (rotated === 'MISSING') {
      this.transport.clearSession(res);
      throw new AppError('SESSION_REVOKED', 401);
    }
    if (rotated === 'REUSED') {
      // The store already destroyed the session family; leave a trail (session id only, never a token).
      await this.audit.record({
        actorId: claims.sub,
        actorRole: null,
        action: 'auth.refresh_reuse',
        targetType: 'session',
        targetId: claims.sid,
        meta: { sid: claims.sid },
        ip: ipBucket(req.ip),
      });
      this.transport.clearSession(res);
      throw new AppError('REFRESH_REUSED', 401);
    }

    // Grace (lost response / concurrent refresh): rotated.newJti is the CURRENT jti, signed again without rotating.
    return this.transport.deliver(res, req, user, claims.sid, rotated.newJti);
  }

  @Post('logout')
  @AllowUnapproved()
  @HttpCode(204)
  @ApiOperation({ operationId: 'logout', summary: 'Revoke the current session' })
  @ApiResponse({ status: 204 })
  async logout(@CurrentUser() user: AuthUser, @Res({ passthrough: true }) res: Response): Promise<void> {
    await this.sessions.revoke(user.sid);
    this.transport.clearSession(res);
  }

  @Post('logout-all')
  @AllowUnapproved()
  @HttpCode(204)
  @ApiOperation({ operationId: 'logoutAll', summary: 'Revoke every session of the current user' })
  @ApiResponse({ status: 204 })
  async logoutAll(@CurrentUser() user: AuthUser, @Res({ passthrough: true }) res: Response): Promise<void> {
    await this.sessions.revokeAll(user.id);
    this.transport.clearSession(res);
  }

  @Get('me')
  @AllowUnapproved()
  @ApiOperation({ operationId: 'getMe', summary: 'The signed-in user' })
  @ApiResponse({ status: 200, type: SessionUserDto })
  async me(@CurrentUser() user: AuthUser): Promise<SessionUserDto> {
    const u = await this.users.findById(user.id);
    if (!u) throw new AppError('UNAUTHORIZED', 401);
    return {
      id: u.id, role: u.role, status: u.status,
      ...(u.statusReason && (u.status === 'rejected' || u.status === 'suspended' || u.status === 'blocked') ? { statusReason: u.statusReason } : {}),
      firstName: u.firstName, lastName: u.lastName,
    };
  }
}
