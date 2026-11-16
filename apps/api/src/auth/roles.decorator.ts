import { SetMetadata } from '@nestjs/common';
import type { Role } from '@seko/shared';

export const ROLES = 'roles';
/** Restrict a route to users holding one of these roles with status `approved`. */
export const Roles = (...roles: Role[]) => SetMetadata(ROLES, roles);
