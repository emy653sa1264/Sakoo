import { SetMetadata } from '@nestjs/common';
import type { Action } from './permissions';

export const CAN_KEY = 'sakko:can';
/**
 * NOT a permission by itself for scoped grants: the guard only rejects scope `none` and attaches req.policyScope.
 * A pass with `with_admin_approval` does NOT mean the caller may act directly; services must branch on
 * needsAdminApproval()/can() against the concrete target.
 *
 * Route needs a role whose policy scope for `action` is not `none` (enforced by the global PoliciesGuard). Target checks belong in services via can(). */
export const Can = (action: Action): MethodDecorator & ClassDecorator => SetMetadata(CAN_KEY, action);
