import type { Request } from 'express';
import type { Scope } from '../rbac/permissions';
import type { AccountStatus, Role } from '../users/account-status';

/** Attached by JwtAuthGuard. role and status come from the database, never from the token. */
export interface AuthUser {
  id: string;
  role: Role;
  sid: string;
  status: AccountStatus;
}

/** Attached by RegistrationScopeGuard for a registration-scope token. It is NEVER combined with `user`. */
export interface RegistrationPrincipal {
  userId: string;
}

export type AuthedRequest = Request & { user?: AuthUser; registration?: RegistrationPrincipal; policyScope?: Scope };

export const ACCESS_COOKIE = 'sakko_at';
export const REFRESH_COOKIE = 'sakko_rt';
export const CLIENT_HEADER = 'x-sakko-client';
export const CSRF_HEADER = 'x-requested-with';
export const CSRF_VALUE = 'sakko-web';

export const isWebClient = (req: Request): boolean => req.headers[CLIENT_HEADER] === 'web';
export const hasCsrfHeader = (req: Request): boolean => req.headers[CSRF_HEADER] === CSRF_VALUE;
