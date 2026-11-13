import { SetMetadata, createParamDecorator, type ExecutionContext } from '@nestjs/common';
import { AppError } from '../../common/errors';
import type { AuthedRequest } from '../auth.types';

export const REGISTRATION_SCOPE = 'sakko:registrationScope';
export type RegistrationMode = 'only' | 'either';

/**
 * Route is reachable ONLY with a registration-scope token (`Authorization: Bearer`, typ `registration`).
 * JwtAuthGuard and StatusGuard skip it; RegistrationScopeGuard verifies the token and sets `req.registration`
 * (never `req.user`). Do not combine with @Roles/@Can: there is no role on such a request.
 */
export const RegistrationScope = (): MethodDecorator & ClassDecorator => SetMetadata(REGISTRATION_SCOPE, 'only' satisfies RegistrationMode);

/**
 * Route accepts EITHER a normal access token (any account status except suspended/blocked, which JwtAuthGuard refuses)
 * OR a registration-scope token. The account-status rule of StatusGuard is deliberately not applied: the route may only
 * ever touch the caller's OWN records, which the handler must derive from {@link RequestOwner}. No @Roles/@Can.
 */
export const AcceptsRegistrationOrAccess = (): MethodDecorator & ClassDecorator =>
  SetMetadata(REGISTRATION_SCOPE, 'either' satisfies RegistrationMode);

export interface Owner {
  userId: string;
  viaRegistration: boolean;
}

/** The id of the caller, resolved ONLY from the verified token (access: req.user, registration: req.registration). */
export const RequestOwner = createParamDecorator((_data: unknown, ctx: ExecutionContext): Owner => {
  const req = ctx.switchToHttp().getRequest<AuthedRequest>();
  if (req.user) return { userId: req.user.id, viaRegistration: false };
  if (req.registration) return { userId: req.registration.userId, viaRegistration: true };
  throw new AppError('UNAUTHORIZED', 401);
});
