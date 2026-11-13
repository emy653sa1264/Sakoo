export type Role =
  | 'student' | 'trainer' | 'club_manager' | 'organization' | 'referee'
  | 'super_admin' | 'users_admin' | 'finance_admin' | 'shop_admin' | 'clubs_admin' | 'judging_admin' | 'content_admin' | 'support';

export type AccountStatus = 'unverified' | 'pending_review' | 'approved' | 'rejected' | 'suspended' | 'blocked';

export const ACCOUNT_STATUSES: readonly AccountStatus[] = ['unverified', 'pending_review', 'approved', 'rejected', 'suspended', 'blocked'];
export const ROLES: readonly Role[] = [
  'student', 'trainer', 'club_manager', 'organization', 'referee',
  'super_admin', 'users_admin', 'finance_admin', 'shop_admin', 'clubs_admin', 'judging_admin', 'content_admin', 'support',
];
const USER_ROLES: readonly Role[] = ['student', 'trainer', 'club_manager', 'organization', 'referee'];

export const isAdminRole = (r: Role | null): boolean => r !== null && !USER_ROLES.includes(r);

const TRANSITIONS: Record<AccountStatus, readonly AccountStatus[]> = {
  unverified: ['pending_review'],
  pending_review: ['approved', 'rejected', 'suspended', 'blocked'],
  rejected: ['pending_review', 'blocked'],
  approved: ['suspended', 'blocked'],
  suspended: ['approved', 'blocked'],
  blocked: ['approved'], // admin only; enforced by UsersService.setStatus
};

export function canTransition(from: AccountStatus, to: AccountStatus): boolean {
  return TRANSITIONS[from]?.includes(to) ?? false;
}

/** Transitions out of these states only an admin actor may perform. */
export const isAdminOnlyTransition = (from: AccountStatus): boolean => from === 'blocked';

export interface Actor {
  id: string | null;
  role: Role | null;
}
