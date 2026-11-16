import { CanActivate, ExecutionContext, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import { IS_PUBLIC } from './public.decorator.js';
import { UsersService } from '../users/users.service.js';
import { AppException } from '../common/errors.js';
import { env } from '../config/env.js';
import { accountSuspended } from './auth.service.js';

const unauthorized = () => new AppException('UNAUTHORIZED', 'لطفاً دوباره وارد شوید.', 401);

@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly jwt: JwtService,
    private readonly users: UsersService,
  ) {}

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC, [ctx.getHandler(), ctx.getClass()]);
    const req = ctx.switchToHttp().getRequest();
    const header: string | undefined = req.headers.authorization;
    const token = header?.startsWith('Bearer ') ? header.slice(7) : undefined;
    if (!token) {
      if (isPublic) return true;
      throw unauthorized();
    }
    let suspended = false;
    try {
      const payload = await this.jwt.verifyAsync<{ sub: string }>(token, { secret: env().JWT_ACCESS_SECRET });
      const user = await this.users.findById(payload.sub);
      if (!user) throw unauthorized();
      if (user.suspended) {
        suspended = true;
        throw accountSuspended();
      }
      req.user = user;
      return true;
    } catch {
      if (isPublic) return true;
      throw suspended ? accountSuspended() : unauthorized();
    }
  }
}
