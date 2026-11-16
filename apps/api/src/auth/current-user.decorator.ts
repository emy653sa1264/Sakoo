import { createParamDecorator, ExecutionContext } from '@nestjs/common';
import type { UserDocument } from '../users/user.schema.js';

export const CurrentUser = createParamDecorator(
  (_: unknown, ctx: ExecutionContext): UserDocument => ctx.switchToHttp().getRequest().user,
);
