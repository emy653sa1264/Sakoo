import { CanActivate, ExecutionContext, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { AppError } from '../../common/errors';
import { UsersService } from '../../users/users.service';
import type { AuthedRequest } from '../auth.types';
import { IS_PUBLIC } from '../decorators/public.decorator';
import { REGISTRATION_SCOPE, type RegistrationMode } from '../decorators/registration-scope.decorator';
import { TokenService } from '../token.service';

const BEARER = /^Bearer ([A-Za-z0-9._~+/=-]+)$/i;

/**
 * Global, registered right after JwtAuthGuard. Only acts on routes marked @RegistrationScope() / @AcceptsRegistrationOrAccess().
 * It reads the token from the Authorization header only (never a cookie), verifies typ `registration`, and requires the
 * account to still exist and be `unverified` (the registration phase). On success it sets `req.registration`; it never sets `req.user`.
 */
@Injectable()
export class RegistrationScopeGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly tokens: TokenService,
    private readonly users: UsersService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const targets = [context.getHandler(), context.getClass()];
    if (this.reflector.getAllAndOverride<boolean>(IS_PUBLIC, targets)) return true;
    const mode = this.reflector.getAllAndOverride<RegistrationMode | undefined>(REGISTRATION_SCOPE, targets);
    if (!mode) return true;
    const req = context.switchToHttp().getRequest<AuthedRequest>();
    if (mode === 'either' && req.user) return true; // authenticated by JwtAuthGuard as a normal user

    const m = BEARER.exec(req.headers.authorization ?? '');
    if (!m) throw new AppError('UNAUTHORIZED', 401);
    const claims = this.tokens.verifyRegistration(m[1]);
    const state = await this.users.getAuthState(claims.sub);
    if (!state || state.status !== 'unverified') throw new AppError('UNAUTHORIZED', 401);
    req.registration = { userId: claims.sub };
    return true;
  }
}
