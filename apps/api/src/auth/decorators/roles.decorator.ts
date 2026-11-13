import { SetMetadata } from '@nestjs/common';
import type { Role } from '../../users/account-status';

export const ROLES_KEY = 'sakko:roles';
/** Route is limited to these roles (enforced by the global RolesGuard). */
export const Roles = (...roles: Role[]): MethodDecorator & ClassDecorator => SetMetadata(ROLES_KEY, roles);
