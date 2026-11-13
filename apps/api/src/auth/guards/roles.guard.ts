import { CanActivate, ExecutionContext, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { AppError } from '../../common/errors';
import type { Role } from '../../users/account-status';
import type { AuthedRequest } from '../auth.types';
import { ROLES_KEY } from '../decorators/roles.decorator';

/** Global; routes without @Roles pass. A @Roles route with no authenticated user is denied. */
@Injectable()
export class RolesGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const roles = this.reflector.getAllAndOverride<Role[] | undefined>(ROLES_KEY, [context.getHandler(), context.getClass()]);
    if (!roles) return true;
    const user = context.switchToHttp().getRequest<AuthedRequest>().user;
    if (!user) throw new AppError('UNAUTHORIZED', 401);
    if (!roles.includes(user.role)) throw new AppError('FORBIDDEN_ROLE', 403);
    return true;
  }
}
