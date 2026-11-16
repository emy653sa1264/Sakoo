import { Body, Controller, Get, HttpCode, Post, Req, Res } from '@nestjs/common';
import type { Request, Response } from 'express';
import { z } from 'zod';
import { mobileSchema, Role } from '@seko/shared';
import { AuthService, REFRESH_TTL_SECONDS, Tokens } from './auth.service.js';
import { Public } from './public.decorator.js';
import { CurrentUser } from './current-user.decorator.js';
import { UsersService } from '../users/users.service.js';
import { UserDocument, toMe } from '../users/user.schema.js';
import { parse } from '../common/zod.js';
import { env } from '../config/env.js';

export const RT_COOKIE = 'seko_rt';

export function sendTokens(res: Response, t: Tokens) {
  res.cookie(RT_COOKIE, t.refreshToken, {
    httpOnly: true,
    sameSite: 'lax',
    secure: env().NODE_ENV === 'production',
    path: '/api/v1/auth',
    maxAge: REFRESH_TTL_SECONDS * 1000,
  });
  return { accessToken: t.accessToken, user: t.user };
}

const LoginBody = z.object({ mobile: mobileSchema, password: z.string().min(1) });
const ActiveRoleBody = z.object({ role: z.enum(Object.values(Role) as [Role, ...Role[]]) });

@Controller('auth')
export class AuthController {
  constructor(
    private readonly auth: AuthService,
    private readonly users: UsersService,
  ) {}

  @Public()
  @Post('login')
  @HttpCode(200)
  async login(@Body() body: unknown, @Res({ passthrough: true }) res: Response) {
    const { mobile, password } = parse(LoginBody, body);
    return sendTokens(res, await this.auth.loginWithPassword(mobile, password));
  }

  @Public()
  @Post('refresh')
  @HttpCode(200)
  async refresh(@Req() req: Request, @Res({ passthrough: true }) res: Response) {
    return sendTokens(res, await this.auth.refresh(req.cookies?.[RT_COOKIE]));
  }

  @Public()
  @Post('logout')
  @HttpCode(204)
  async logout(@Req() req: Request, @Res({ passthrough: true }) res: Response) {
    await this.auth.logout(req.cookies?.[RT_COOKIE]);
    res.clearCookie(RT_COOKIE, { path: '/api/v1/auth' });
  }

  @Get('me')
  me(@CurrentUser() user: UserDocument) {
    return toMe(user);
  }

  @Post('active-role')
  @HttpCode(200)
  async activeRole(@CurrentUser() user: UserDocument, @Body() body: unknown) {
    const { role } = parse(ActiveRoleBody, body);
    return toMe(await this.users.setActiveRole(user, role));
  }
}
