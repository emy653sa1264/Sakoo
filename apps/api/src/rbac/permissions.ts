import type { Role } from '../users/account-status';

export type Action =
  | 'view_student_profile'
  | 'log_training_session'
  | 'request_certificate'
  | 'issue_certificate'
  | 'cast_referee_vote'
  | 'view_student_identity_in_case'
  | 'edit_club_finance'
  | 'approve_documents'
  | 'export_report'
  | 'delete_account'
  | 'manage_users'
  | 'manage_settings'
  | 'manage_catalog';

export type Scope = 'self' | 'own_students' | 'club' | 'organization' | 'covered' | 'all' | 'with_admin_approval' | 'none';

export const ACTIONS: readonly Action[] = [
  'view_student_profile', 'log_training_session', 'request_certificate', 'issue_certificate', 'cast_referee_vote',
  'view_student_identity_in_case', 'edit_club_finance', 'approve_documents', 'export_report', 'delete_account',
  'manage_users', 'manage_settings', 'manage_catalog',
];
export const SCOPES: readonly Scope[] = ['self', 'own_students', 'club', 'organization', 'covered', 'all', 'with_admin_approval', 'none'];

/**
 * THE policy table. Every Role x Action is written out; `Record<Role, Record<Action, Scope>>` makes the
 * compiler reject a missing role or action, and there is deliberately no default.
 *
 * End-user roles encode docs/v1.1/06-access-matrix.md (هنرجو, مربی, مدیر باشگاه, شخص حقوقی, داور) exactly.
 * super_admin is the matrix's "ادمین" column, plus the manage_* actions.
 *
 * CONTROLLER DEFAULTS: docs/08 §38 only NAMES the other admin roles; their mapping below is a controller default
 * (least privilege), not product text. Review it with the product owner before relying on it. No staff role other
 * than super_admin takes part in training/certificate requests or votes, so they get `none` there.
 */
const TABLE: Record<Role, Record<Action, Scope>> = {
  // ---- end users (v1.1 06) ----
  student: {
    view_student_profile: 'self', log_training_session: 'none', request_certificate: 'self', issue_certificate: 'none',
    cast_referee_vote: 'none', view_student_identity_in_case: 'none', edit_club_finance: 'none', approve_documents: 'none',
    export_report: 'self', delete_account: 'self', manage_users: 'none', manage_settings: 'none', manage_catalog: 'none',
  },
  trainer: {
    view_student_profile: 'own_students', log_training_session: 'own_students', request_certificate: 'none', issue_certificate: 'none',
    cast_referee_vote: 'none', view_student_identity_in_case: 'none', edit_club_finance: 'none', approve_documents: 'none',
    export_report: 'own_students', delete_account: 'with_admin_approval', manage_users: 'none', manage_settings: 'none', manage_catalog: 'none',
  },
  club_manager: {
    view_student_profile: 'club', log_training_session: 'none', request_certificate: 'none', issue_certificate: 'none',
    cast_referee_vote: 'none', view_student_identity_in_case: 'none', edit_club_finance: 'club', approve_documents: 'none',
    export_report: 'club', delete_account: 'with_admin_approval', manage_users: 'none', manage_settings: 'none', manage_catalog: 'none',
  },
  organization: {
    view_student_profile: 'covered', log_training_session: 'none', request_certificate: 'none', issue_certificate: 'none',
    cast_referee_vote: 'none', view_student_identity_in_case: 'none', edit_club_finance: 'organization', approve_documents: 'none',
    export_report: 'organization', delete_account: 'with_admin_approval', manage_users: 'none', manage_settings: 'none', manage_catalog: 'none',
  },
  referee: {
    view_student_profile: 'none', log_training_session: 'none', request_certificate: 'none', issue_certificate: 'none',
    cast_referee_vote: 'self', view_student_identity_in_case: 'none', edit_club_finance: 'none', approve_documents: 'none',
    export_report: 'self', delete_account: 'with_admin_approval', manage_users: 'none', manage_settings: 'none', manage_catalog: 'none',
  },
  // ---- staff ----
  super_admin: {
    view_student_profile: 'all', log_training_session: 'all', request_certificate: 'all', issue_certificate: 'all',
    cast_referee_vote: 'none', view_student_identity_in_case: 'all', edit_club_finance: 'all', approve_documents: 'all',
    export_report: 'all', delete_account: 'all', manage_users: 'all', manage_settings: 'all', manage_catalog: 'all',
  },
  // CONTROLLER DEFAULT
  users_admin: {
    view_student_profile: 'all', log_training_session: 'none', request_certificate: 'none', issue_certificate: 'none',
    cast_referee_vote: 'none', view_student_identity_in_case: 'none', edit_club_finance: 'none', approve_documents: 'all',
    export_report: 'all', delete_account: 'all', manage_users: 'all', manage_settings: 'all', manage_catalog: 'all',
  },
  // CONTROLLER DEFAULT
  finance_admin: {
    view_student_profile: 'none', log_training_session: 'none', request_certificate: 'none', issue_certificate: 'none',
    cast_referee_vote: 'none', view_student_identity_in_case: 'none', edit_club_finance: 'all', approve_documents: 'none',
    export_report: 'all', delete_account: 'none', manage_users: 'none', manage_settings: 'none', manage_catalog: 'none',
  },
  // CONTROLLER DEFAULT
  shop_admin: {
    view_student_profile: 'none', log_training_session: 'none', request_certificate: 'none', issue_certificate: 'none',
    cast_referee_vote: 'none', view_student_identity_in_case: 'none', edit_club_finance: 'none', approve_documents: 'none',
    export_report: 'all', delete_account: 'none', manage_users: 'none', manage_settings: 'none', manage_catalog: 'none',
  },
  // CONTROLLER DEFAULT
  clubs_admin: {
    view_student_profile: 'all', log_training_session: 'none', request_certificate: 'none', issue_certificate: 'none',
    cast_referee_vote: 'none', view_student_identity_in_case: 'none', edit_club_finance: 'none', approve_documents: 'none',
    export_report: 'all', delete_account: 'none', manage_users: 'none', manage_settings: 'none', manage_catalog: 'none',
  },
  // CONTROLLER DEFAULT
  judging_admin: {
    view_student_profile: 'all', log_training_session: 'none', request_certificate: 'none', issue_certificate: 'all',
    cast_referee_vote: 'none', view_student_identity_in_case: 'all', edit_club_finance: 'none', approve_documents: 'none',
    export_report: 'all', delete_account: 'none', manage_users: 'none', manage_settings: 'none', manage_catalog: 'none',
  },
  // CONTROLLER DEFAULT
  content_admin: {
    view_student_profile: 'none', log_training_session: 'none', request_certificate: 'none', issue_certificate: 'none',
    cast_referee_vote: 'none', view_student_identity_in_case: 'none', edit_club_finance: 'none', approve_documents: 'none',
    export_report: 'all', delete_account: 'none', manage_users: 'none', manage_settings: 'none', manage_catalog: 'none',
  },
  // CONTROLLER DEFAULT (read-only)
  support: {
    view_student_profile: 'all', log_training_session: 'none', request_certificate: 'none', issue_certificate: 'none',
    cast_referee_vote: 'none', view_student_identity_in_case: 'none', edit_club_finance: 'none', approve_documents: 'none',
    export_report: 'none', delete_account: 'none', manage_users: 'none', manage_settings: 'none', manage_catalog: 'none',
  },
};

/**
 * Phase-1 `manage_settings` / `manage_catalog` cover NON-financial settings only: document limits, OTP/SMS limits and
 * templates, contact info, app version policy. Financial settings (fees, splits, commissions) will get their OWN action
 * `manage_finance_settings` (finance_admin + super_admin) in Phase 4; do not route them through manage_settings.
 *
 * PII-masking rule: admin LISTS always mask the national ID; user DETAIL returns the full national ID and mobile ONLY
 * for FULL_PII_ROLES (audited); every other staff role gets masked values.
 * TODO(T13): enforce this in the admin users endpoints using FULL_PII_ROLES.
 */
export const FULL_PII_ROLES: readonly Role[] = ['super_admin', 'users_admin'];

/** Role-level scope of an action. The only place permissions are decided; services refine it against a concrete target with can(). */
export function grant(role: Role, action: Action): Scope {
  return TABLE[role][action];
}
