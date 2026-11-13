import type { Role } from '../users/account-status';
import { grant, type Action } from './permissions';

/** Who is acting, plus the relations needed to evaluate the scoped grants. */
export interface ActorContext {
  id: string;
  role: Role;
  clubId?: string;
  orgId?: string;
}

/** The resource being touched. Only the relations known for it need to be present. */
export interface PolicyTarget {
  ownerId?: string;
  clubId?: string;
  orgId?: string;
  coachId?: string;
}

const same = (a: string | undefined, b: string | undefined): boolean => a !== undefined && b !== undefined && a === b;

/** Own properties only: an inherited field (prototype pollution) must never satisfy a relation check. */
const rel = (target: PolicyTarget | undefined, key: keyof PolicyTarget): string | undefined =>
  target !== undefined && Object.hasOwn(target, key) ? target[key] : undefined;

/**
 * Pure authorization decision. A scope that needs a relation the caller did not supply (or the user lacks) is
 * denied: absence never matches absence. `with_admin_approval` is never a direct permission; the later delete-account
 * flow asks needsAdminApproval() and routes the request to an admin instead.
 */
export function can(user: ActorContext, action: Action, target?: PolicyTarget): boolean {
  const scope = grant(user.role, action);
  switch (scope) {
    case 'all':
      return true;
    case 'none':
    case 'with_admin_approval':
      return false;
    case 'self':
      return same(rel(target, 'ownerId'), user.id);
    case 'own_students':
      return same(rel(target, 'coachId'), user.id);
    case 'club':
      return same(rel(target, 'clubId'), user.clubId);
    case 'organization':
    case 'covered':
      return same(rel(target, 'orgId'), user.orgId);
    default: {
      const unreachable: never = scope;
      return unreachable;
    }
  }
}

/** True when the role may only perform the action through an admin-approved request. */
export const needsAdminApproval = (role: Role, action: Action): boolean => grant(role, action) === 'with_admin_approval';
