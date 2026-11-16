import { CanActivate, ExecutionContext, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Role } from '@seko/shared';
import { ROLES } from './roles.decorator.js';
import { AppException } from '../common/errors.js';
import type { UserDocument } from '../users/user.schema.js';

@Injectable()
export class RolesGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(ctx: ExecutionContext): boolean {
    const roles = this.reflector.getAllAndOverride<Role[] | undefined>(ROLES, [ctx.getHandler(), ctx.getClass()]);
    if (!roles?.length) return true;
    const user: UserDocument | undefined = ctx.switchToHttp().getRequest().user;
    const ok = !!user?.roles.some((r) => r.status === 'approved' && roles.includes(r.role));
    if (!ok) throw new AppException('FORBIDDEN', 'به این بخش دسترسی ندارید.', 403);
    return true;
  }
}
