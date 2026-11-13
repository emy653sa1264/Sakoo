import { CanActivate, ExecutionContext, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { AppError } from '../../common/errors';
import type { AccountStatus } from '../../users/account-status';
import type { AuthedRequest } from '../auth.types';
import { ALLOW_UNAPPROVED } from '../decorators/allow-unapproved.decorator';
import { IS_PUBLIC } from '../decorators/public.decorator';
import { REGISTRATION_SCOPE, type RegistrationMode } from '../decorators/registration-scope.decorator';

/**
 * Global, APPROVED BY DEFAULT: every non-@Public route requires status `approved` unless it opts out with
 * @AllowUnapproved(). A new route can therefore never be reached by a pending or rejected account by accident.
 * Routes marked @RegistrationScope() / @AcceptsRegistrationOrAccess() are decided by RegistrationScopeGuard: a verified
 * registration principal passes, and for 'either' an access-token user passes at any status JwtAuthGuard let through
 * (suspended and blocked are already refused there). Such routes may only touch the caller's own records.
 */
@Injectable()
export class StatusGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const targets = [context.getHandler(), context.getClass()];
    if (this.reflector.getAllAndOverride<boolean>(IS_PUBLIC, targets)) return true;
    const req = context.switchToHttp().getRequest<AuthedRequest>();
    const scope = this.reflector.getAllAndOverride<RegistrationMode | undefined>(REGISTRATION_SCOPE, targets);
    if (scope) {
      if (req.registration || (scope === 'either' && req.user)) return true;
      throw new AppError('UNAUTHORIZED', 401);
    }
    const user = req.user;
    if (!user) throw new AppError('UNAUTHORIZED', 401);
    if (user.status === 'approved') return true;
    const allow = this.reflector.getAllAndOverride<true | AccountStatus[] | undefined>(ALLOW_UNAPPROVED, targets);
    if (allow === true || (Array.isArray(allow) && allow.includes(user.status))) return true;
    throw new AppError('ACCOUNT_NOT_APPROVED', 403);
  }
}
