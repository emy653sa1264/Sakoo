import { SetMetadata } from '@nestjs/common';
import type { Action } from './permissions';

export const CAN_KEY = 'sakko:can';
/** Route needs a role whose policy scope for `action` is not `none` (enforced by the global PoliciesGuard). Target checks belong in services via can(). */
export const Can = (action: Action): MethodDecorator & ClassDecorator => SetMetadata(CAN_KEY, action);
