import { CanActivate, ExecutionContext, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { AuthedRequest } from '../auth/auth.types';
import { AppError } from '../common/errors';
import { CAN_KEY } from './can.decorator';
import { grant, type Action } from './permissions';

/**
 * Global; routes without @Can pass. For @Can routes the role-level scope must not be `none`; the scope is attached as
 * req.policyScope so services can run the target check with can(). Registered after the Roles and Status guards.
 */
@Injectable()
export class PoliciesGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const action = this.reflector.getAllAndOverride<Action | undefined>(CAN_KEY, [context.getHandler(), context.getClass()]);
    if (!action) return true;
    const req = context.switchToHttp().getRequest<AuthedRequest>();
    if (!req.user) throw new AppError('UNAUTHORIZED', 401);
    const scope = grant(req.user.role, action);
    if (scope === 'none') throw new AppError('FORBIDDEN_POLICY', 403);
    req.policyScope = scope;
    return true;
  }
}
