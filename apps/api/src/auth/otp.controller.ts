import { Body, Controller, HttpCode, Post, Res } from '@nestjs/common';
import type { Response } from 'express';
import { JwtService } from '@nestjs/jwt';
import { z } from 'zod';
import { mobileSchema, passwordSchema, digitsSchema } from '@seko/shared';
import { Public } from './public.decorator.js';
import { OtpService } from './otp.service.js';
import { AuthService } from './auth.service.js';
import { sendTokens } from './auth.controller.js';
import { UsersService } from '../users/users.service.js';
import { parse } from '../common/zod.js';
import { AppException } from '../common/errors.js';
import { env } from '../config/env.js';

const Purpose = z.enum(['signup', 'login']);
const RequestBody = z.object({ mobile: mobileSchema, purpose: Purpose });
const VerifyBody = z.object({ mobile: mobileSchema, purpose: Purpose, code: digitsSchema(6) });
const RegisterBody = z.object({ signupToken: z.string().min(1), password: passwordSchema });

const SIGNUP_TOKEN_TTL_SECONDS = 600;

@Public()
@Controller('auth')
export class OtpController {
  constructor(
    private readonly otp: OtpService,
    private readonly auth: AuthService,
    private readonly users: UsersService,
    private readonly jwt: JwtService,
  ) {}

  @Post('otp/request')
  @HttpCode(204)
  async request(@Body() body: unknown) {
    const { mobile, purpose } = parse(RequestBody, body);
    // Same response whether or not the number has an account (no enumeration).
    // Signup conflicts are reported only after the caller proves they own the number (see verify).
    const deliver = purpose !== 'login' || !!(await this.users.findByMobile(mobile));
    await this.otp.send(mobile, purpose, { deliver });
  }

  @Post('otp/verify')
  @HttpCode(200)
  async verify(@Body() body: unknown, @Res({ passthrough: true }) res: Response) {
    const { mobile, purpose, code } = parse(VerifyBody, body);
    await this.otp.verify(mobile, purpose, code);
    if (purpose === 'signup') {
      if (await this.users.findByMobile(mobile)) {
        throw new AppException('MOBILE_TAKEN', 'این شماره قبلاً ثبت شده است. وارد شوید.', 409);
      }
      const signupToken = await this.jwt.signAsync(
        { mobile, typ: 'signup' },
        { secret: env().JWT_ACCESS_SECRET, expiresIn: SIGNUP_TOKEN_TTL_SECONDS },
      );
      return { signupToken };
    }
    const user = await this.users.findByMobile(mobile);
    if (!user) throw new AppException('INVALID_CREDENTIALS', 'حسابی با این شماره پیدا نشد.', 401);
    return sendTokens(res, await this.auth.issue(user));
  }

  @Post('register')
  @HttpCode(201)
  async register(@Body() body: unknown, @Res({ passthrough: true }) res: Response) {
    const { signupToken, password } = parse(RegisterBody, body);
    const payload = await this.jwt
      .verifyAsync<{ mobile: string; typ: string }>(signupToken, { secret: env().JWT_ACCESS_SECRET })
      .catch(() => null);
    if (!payload || payload.typ !== 'signup') {
      throw new AppException('INVALID_SIGNUP_TOKEN', 'تأیید شماره موبایل منقضی شده است. دوباره کد بگیرید.', 401);
    }
    const user = await this.users.create({ mobile: payload.mobile, password });
    return sendTokens(res, await this.auth.issue(user));
  }
}
