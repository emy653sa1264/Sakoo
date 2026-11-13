import { CanActivate, ExecutionContext, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { AppError } from '../../common/errors';
import type { AuthedRequest } from '../auth.types';
import { REQUIRE_APPROVED } from '../decorators/require-approved.decorator';

/** Global; only routes marked @RequireApproved() are gated. */
@Injectable()
export class StatusGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    if (!this.reflector.getAllAndOverride<boolean>(REQUIRE_APPROVED, [context.getHandler(), context.getClass()])) return true;
    const user = context.switchToHttp().getRequest<AuthedRequest>().user;
    if (!user) throw new AppError('UNAUTHORIZED', 401);
    if (user.status !== 'approved') throw new AppError('ACCOUNT_NOT_APPROVED', 403);
    return true;
  }
}
