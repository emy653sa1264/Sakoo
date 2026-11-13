import { createParamDecorator, type ExecutionContext } from '@nestjs/common';
import { AppError } from '../../common/errors';
import type { AuthedRequest, AuthUser } from '../auth.types';

/** The authenticated user attached by JwtAuthGuard; 401 if the route was (mis)marked @Public. */
export const CurrentUser = createParamDecorator((_data: unknown, ctx: ExecutionContext): AuthUser => {
  const user = ctx.switchToHttp().getRequest<AuthedRequest>().user;
  if (!user) throw new AppError('UNAUTHORIZED', 401);
  return user;
});
