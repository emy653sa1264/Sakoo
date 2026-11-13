import { CanActivate, ExecutionContext, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { AppError } from '../../common/errors';
import type { Role } from '../../users/account-status';
import type { AuthedRequest } from '../auth.types';
import { ROLES_KEY } from '../decorators/roles.decorator';

/**
 * Global; routes without @Roles pass. A @Roles route with no authenticated user is denied.
 * When both the controller class and the handler carry @Roles the user's role must be in BOTH lists (intersection),
 * so a method can only narrow a class-level restriction, never widen it.
 */
@Injectable()
export class RolesGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const lists = [context.getClass(), context.getHandler()]
      .map((t) => this.reflector.get<Role[] | undefined>(ROLES_KEY, t))
      .filter((l): l is Role[] => l !== undefined);
    if (lists.length === 0) return true;
    const user = context.switchToHttp().getRequest<AuthedRequest>().user;
    if (!user) throw new AppError('UNAUTHORIZED', 401);
    if (!lists.every((l) => l.includes(user.role))) throw new AppError('FORBIDDEN_ROLE', 403);
    return true;
  }
}
