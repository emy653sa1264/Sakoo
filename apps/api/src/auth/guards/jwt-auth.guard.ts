import { CanActivate, ExecutionContext, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { AppError } from '../../common/errors';
import { UsersService } from '../../users/users.service';
import { ACCESS_COOKIE, hasCsrfHeader, type AuthedRequest } from '../auth.types';
import { IS_PUBLIC } from '../decorators/public.decorator';
import { REGISTRATION_SCOPE, type RegistrationMode } from '../decorators/registration-scope.decorator';
import { SessionStore } from '../session.store';
import { TokenService } from '../token.service';

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);
const BEARER = /^Bearer ([A-Za-z0-9._~+/=-]+)$/i;

/**
 * Global authentication. Every request (not only login) re-checks the session in Redis and the user in
 * Mongo, so a revoked session, suspension or block takes effect on the very next request. The cost is one
 * Redis EXISTS plus one indexed Mongo lookup per authenticated request; accepted for Phase 1.
 */
@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly tokens: TokenService,
    private readonly sessions: SessionStore,
    private readonly users: UsersService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    if (this.reflector.getAllAndOverride<boolean>(IS_PUBLIC, [context.getHandler(), context.getClass()])) return true;
    const req = context.switchToHttp().getRequest<AuthedRequest>();

    // Registration-scope routes: 'only' is left entirely to RegistrationScopeGuard; 'either' too, but only when the
    // presented Bearer token CLAIMS to be a registration token (RegistrationScopeGuard then verifies it, and a route
    // marked this way is refused unless that verification or this guard's own access check succeeded).
    const mode = this.reflector.getAllAndOverride<RegistrationMode | undefined>(REGISTRATION_SCOPE, [context.getHandler(), context.getClass()]);
    if (mode === 'only') return true;

    const { token, viaCookie } = this.extract(req);
    if (!token) throw new AppError('UNAUTHORIZED', 401);
    if (mode === 'either' && !viaCookie && this.tokens.peekType(token) === 'registration') return true;
    const claims = this.tokens.verifyAccess(token);

    // Cookies ride along on cross-site requests; a custom header cannot be sent cross-site without CORS approval.
    if (viaCookie && !SAFE_METHODS.has(req.method) && !hasCsrfHeader(req)) throw new AppError('CSRF_HEADER_REQUIRED', 403);

    if (!(await this.sessions.isActive(claims.sid))) throw new AppError('SESSION_REVOKED', 401);
    const state = await this.users.getAuthState(claims.sub);
    if (!state || state.status === 'suspended' || state.status === 'blocked') throw new AppError('SESSION_REVOKED', 401);

    req.user = { id: claims.sub, role: state.role, sid: claims.sid, status: state.status };
    return true;
  }

  /** A presented Authorization header always wins (and is never silently ignored in favour of a cookie). */
  private extract(req: AuthedRequest): { token?: string; viaCookie: boolean } {
    const header = req.headers.authorization;
    if (header !== undefined) {
      const m = BEARER.exec(header);
      return { token: m?.[1], viaCookie: false };
    }
    const cookie = (req.cookies as Record<string, unknown> | undefined)?.[ACCESS_COOKIE];
    return { token: typeof cookie === 'string' && cookie ? cookie : undefined, viaCookie: true };
  }
}
